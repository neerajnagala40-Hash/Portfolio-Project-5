import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { team } from '../helpers/api.js';
import { createBoard, loadBoard, createCard } from '../helpers/boards.js';
import { runOverdueReminders } from '../../src/jobs/overdue-reminders.js';
import { sentEmails, clearSentEmails } from '../../src/services/email.js';
import { Card } from '../../src/models/index.js';

const DAY = 86_400_000;
function daysFromNow(days) { return new Date(Date.now() + days * DAY).toISOString(); }

describe('urgent tasks, overdue reminders and /ops', function suite() {
  let server;
  let cast;
  let lists;
  const OPS = { user: 'ops-admin', password: 'ops-test-password-123' };

  before(async function start() { server = await startTestServer({ ops: OPS }); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    cast = await team(server.baseUrl);
    // After the setup: team() sends invitation emails.
    clearSentEmails();
    const board = await createBoard(cast.owner, cast.workspace.id, { title: 'Launch' });
    ({ lists } = await loadBoard(cast.owner, board.id));
  });

  function assignTo(person, title, fields = {}) {
    return createCard(cast.owner, lists[0].id, { title, assignees: [person.user.id], ...fields });
  }

  it('ranks my open assigned cards: overdue first, then due date, then priority', async function ranking() {
    const { owner, member } = cast;
    await assignTo(member, 'Later low', { dueDate: daysFromNow(5), priority: 'low' });
    await assignTo(member, 'No date urgent', { priority: 'urgent' });
    await assignTo(member, 'Overdue', { dueDate: daysFromNow(-2) });
    await assignTo(member, 'Tomorrow', { dueDate: daysFromNow(1) });
    await assignTo(member, 'Done overdue', { dueDate: daysFromNow(-3), done: true });
    await assignTo(owner, 'Not mine', { dueDate: daysFromNow(-9) });

    const response = await member.client.get('/api/me/urgent?limit=3', { token: member.token });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.cards.map(function t(e) { return e.card.title; }), ['Overdue', 'Tomorrow', 'Later low']);
    assert.deepEqual(response.body.cards.map(function r(e) { return e.rank; }), [1, 2, 3]);
    assert.equal(response.body.cards[0].overdue, true);
    assert.equal(response.body.cards[0].board.title, 'Launch');
    assert.deepEqual(response.body.meta, { openAssigned: 4, overdue: 1 });
    assert.equal((await member.client.get('/api/me/urgent?limit=500', { token: member.token })).status, 400);
  });

  it('forgets cards from a workspace I was removed from', async function removed() {
    const { owner, member, workspace } = cast;
    await assignTo(member, 'Overdue', { dueDate: daysFromNow(-1) });
    await owner.client.delete(`/api/workspaces/${workspace.id}/members/${member.user.id}`, { token: owner.token });
    const response = await member.client.get('/api/me/urgent', { token: member.token });
    assert.deepEqual(response.body.cards, []);
  });

  it('emails one digest per assignee, once per due date, and catches up after missed runs', async function reminders() {
    const { member, viewer } = cast;
    const late = await assignTo(member, 'Late one', { dueDate: daysFromNow(-1) });
    await assignTo(member, 'Late two', { dueDate: daysFromNow(-2) });
    await assignTo(member, 'Future', { dueDate: daysFromNow(2) });

    const first = await runOverdueReminders();
    assert.equal(first.cards, 2);
    const emails = sentEmails();
    assert.equal(emails.length, 1);
    assert.equal(emails[0].to, member.user.email);
    assert.match(emails[0].subject, /2 overdue cards/);
    assert.match(emails[0].text, /Late one/);
    assert.ok(!emails.some(function toViewer(e) { return e.to === viewer.user.email; }));

    // Running again (a double run, or the next interval) sends nothing new.
    const second = await runOverdueReminders();
    assert.equal(second.cards, 0);
    assert.equal(sentEmails().length, 1);

    // Moving the due date re-arms the reminder for the new date.
    await member.client.patch(`/api/cards/${late.id}`, { token: member.token, json: { dueDate: daysFromNow(-0.5) } });
    const third = await runOverdueReminders();
    assert.equal(third.cards, 1);
    assert.equal(sentEmails().length, 2);
  });

  it('never emails demo addresses, but still marks them so the job stays quiet', async function demo() {
    const { member } = cast;
    const card = await assignTo(member, 'Demo late', { dueDate: daysFromNow(-1) });
    // Simulate a seeded demo user: change the address directly.
    const { User } = await import('../../src/models/index.js');
    await User.updateOne({ _id: member.user.id }, { email: 'member@tasksync.demo' });
    const result = await runOverdueReminders();
    assert.equal(result.skippedDemo, 1);
    assert.equal(sentEmails().length, 0);
    assert.ok((await Card.findById(card.id)).reminderSentFor);
  });

  it('protects /ops with basic auth and reports status', async function ops() {
    const anonymous = await fetch(`${server.baseUrl}/ops`);
    assert.equal(anonymous.status, 401);
    assert.match(anonymous.headers.get('www-authenticate'), /Basic realm="TaskSync ops"/);
    const wrong = await fetch(`${server.baseUrl}/ops`, { headers: { authorization: `Basic ${Buffer.from('ops-admin:nope').toString('base64')}` } });
    assert.equal(wrong.status, 401);
    const ok = await fetch(`${server.baseUrl}/ops`, { headers: { authorization: `Basic ${Buffer.from(`${OPS.user}:${OPS.password}`).toString('base64')}` } });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.database, 'up');
    assert.equal(body.counts.boards, 1);
    assert.ok('sockets' in body && 'reminders' in body);
    assert.equal(ok.headers.get('cache-control'), 'no-store');
  });
});
