import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { signUp, team } from '../helpers/api.js';
import { createBoard, loadBoard, createCard, titlesInList } from '../helpers/boards.js';
import { Card, List } from '../../src/models/index.js';
import { STEP } from '../../src/lib/positions.js';

describe('boards, lists and cards', function suite() {
  let server;
  let cast;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    cast = await team(server.baseUrl);
  });

  it('creates a board with To do / Doing / Done and loads it in one response', async function create() {
    const { owner, workspace } = cast;
    const board = await createBoard(owner, workspace.id, { color: 'green' });
    const payload = await loadBoard(owner, board.id);
    assert.deepEqual(payload.lists.map(function t(l) { return l.title; }), ['To do', 'Doing', 'Done']);
    assert.equal(payload.board.color, 'green');
    assert.equal(payload.members.length, 3);
    assert.equal(payload.myRole, 'owner');
    const listed = await owner.client.get(`/api/workspaces/${workspace.id}/boards`, { token: owner.token });
    assert.equal(listed.body.boards[0].cardCount, 0);
  });

  it('lets members create and edit, and stops viewers on the server', async function roles() {
    const { owner, member, viewer, workspace } = cast;
    const board = await createBoard(member, workspace.id);
    const { lists } = await loadBoard(viewer, board.id);
    const card = await createCard(member, lists[0].id, { title: 'Member card' });

    const attempts = [
      viewer.client.post(`/api/workspaces/${workspace.id}/boards`, { token: viewer.token, json: { title: 'Nope' } }),
      viewer.client.post(`/api/lists/${lists[0].id}/cards`, { token: viewer.token, json: { title: 'Nope' } }),
      viewer.client.patch(`/api/cards/${card.id}`, { token: viewer.token, json: { title: 'Hacked' } }),
      viewer.client.post(`/api/cards/${card.id}/move`, { token: viewer.token, json: { index: 0, listId: lists[1].id } }),
      viewer.client.delete(`/api/cards/${card.id}`, { token: viewer.token }),
      viewer.client.post(`/api/boards/${board.id}/lists`, { token: viewer.token, json: { title: 'Nope' } }),
      viewer.client.patch(`/api/lists/${lists[0].id}`, { token: viewer.token, json: { title: 'Nope' } }),
      viewer.client.delete(`/api/lists/${lists[0].id}`, { token: viewer.token }),
      viewer.client.patch(`/api/boards/${board.id}`, { token: viewer.token, json: { title: 'Nope' } })
    ];
    for (const response of await Promise.all(attempts)) {
      assert.equal(response.status, 403);
      assert.match(response.body.error.message, /Viewers can look/);
    }
    // Nothing changed.
    const after = await Card.findById(card.id);
    assert.equal(after.title, 'Member card');
    // Viewers can read.
    assert.equal((await viewer.client.get(`/api/cards/${card.id}`, { token: viewer.token })).status, 200);
    // Only owners delete boards.
    assert.equal((await member.client.delete(`/api/boards/${board.id}`, { token: member.token })).status, 403);
    assert.equal((await owner.client.delete(`/api/boards/${board.id}`, { token: owner.token })).status, 204);
  });

  it('hides boards, lists and cards from strangers with 404', async function strangers() {
    const { owner, workspace } = cast;
    const stranger = await signUp(server.baseUrl);
    const board = await createBoard(owner, workspace.id);
    const { lists } = await loadBoard(owner, board.id);
    const card = await createCard(owner, lists[0].id);
    for (const path of [`/api/boards/${board.id}`, `/api/cards/${card.id}`]) {
      assert.equal((await stranger.client.get(path, { token: stranger.token })).status, 404);
    }
    assert.equal((await stranger.client.patch(`/api/lists/${lists[0].id}`, { token: stranger.token, json: { title: 'x' } })).status, 404);
  });

  it('saves every card field and validates them', async function fields() {
    const { owner, member, viewer, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const { lists } = await loadBoard(owner, board.id);
    const card = await createCard(owner, lists[0].id, { title: 'Ship it' });

    const updated = await owner.client.patch(`/api/cards/${card.id}`, {
      token: owner.token,
      json: {
        description: 'Details', priority: 'urgent', dueDate: '2027-02-01T09:00:00.000Z', done: true,
        assignees: [member.user.id, member.user.id, owner.user.id],
        labels: [{ name: 'Bug', color: 'red', sneaky: 'x' }]
      }
    });
    assert.equal(updated.status, 200);
    const result = updated.body.card;
    assert.equal(result.priority, 'urgent');
    assert.equal(result.dueDate, '2027-02-01T09:00:00.000Z');
    assert.equal(result.done, true);
    assert.ok(result.doneAt);
    assert.deepEqual(result.assignees, [member.user.id, owner.user.id]);
    assert.deepEqual(result.labels, [{ name: 'Bug', color: 'red' }]);
    assert.equal(result.version, 2);

    const cleared = await owner.client.patch(`/api/cards/${card.id}`, { token: owner.token, json: { dueDate: null, done: false } });
    assert.equal(cleared.body.card.dueDate, null);
    assert.equal(cleared.body.card.doneAt, null);

    const bad = await owner.client.patch(`/api/cards/${card.id}`, {
      token: owner.token,
      json: { title: '', priority: 'whenever', dueDate: 'tomorrow', done: 'yes', labels: [{ color: 'neon' }], assignees: ['nope'] }
    });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.body.error.details.map(function f(d) { return d.field; }).sort(), ['assignees', 'done', 'dueDate', 'labels', 'priority', 'title']);

    // Viewers and strangers can't be assigned.
    const viewerAssigned = await owner.client.patch(`/api/cards/${card.id}`, { token: owner.token, json: { assignees: [viewer.user.id] } });
    assert.equal(viewerAssigned.status, 400);

    // Fields that no rule declares are ignored (no mass assignment).
    const sneaky = await owner.client.patch(`/api/cards/${card.id}`, { token: owner.token, json: { title: 'Ok', board: '000000000000000000000000', version: 99, commentCount: 5 } });
    assert.equal(sneaky.body.card.board, board.id);
    assert.equal(sneaky.body.card.commentCount, 0);
  });

  it('reorders cards with one write, and moves them between lists', async function moving() {
    const { owner, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const { lists } = await loadBoard(owner, board.id);
    const [todo, doing] = lists;
    const a = await createCard(owner, todo.id, { title: 'A' });
    await createCard(owner, todo.id, { title: 'B' });
    const c = await createCard(owner, todo.id, { title: 'C' });
    assert.equal(c.position, 3 * STEP);

    const moved = await owner.client.post(`/api/cards/${c.id}/move`, { token: owner.token, json: { index: 1 } });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.card.position, 1.5 * STEP);
    assert.equal(moved.body.reordered, null);
    assert.deepEqual(titlesInList(await loadBoard(owner, board.id), todo.id), ['A', 'C', 'B']);

    const across = await owner.client.post(`/api/cards/${a.id}/move`, { token: owner.token, json: { listId: doing.id, index: 0 } });
    assert.equal(across.body.card.list, doing.id);
    const payload = await loadBoard(owner, board.id);
    assert.deepEqual(titlesInList(payload, todo.id), ['C', 'B']);
    assert.deepEqual(titlesInList(payload, doing.id), ['A']);

    // Inserting at an index on create.
    await createCard(owner, todo.id, { title: 'Top', index: 0 });
    assert.deepEqual(titlesInList(await loadBoard(owner, board.id), todo.id), ['Top', 'C', 'B']);
  });

  it('rebalances a list once the gap between two cards is used up', async function rebalancing() {
    const { owner, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const { lists } = await loadBoard(owner, board.id);
    const first = await createCard(owner, lists[0].id, { title: 'first' });
    const last = await createCard(owner, lists[0].id, { title: 'last' });
    // Squeeze two cards' positions together as if after many moves.
    await Card.updateOne({ _id: last.id }, { $set: { position: first.position + 1e-9 } });
    const middle = await createCard(owner, lists[0].id, { title: 'middle' });
    const response = await owner.client.post(`/api/cards/${middle.id}/move`, { token: owner.token, json: { index: 1 } });
    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body.reordered));
    assert.deepEqual(response.body.reordered.map(function p(r) { return r.position; }), [STEP, 2 * STEP, 3 * STEP]);
    assert.deepEqual(titlesInList(await loadBoard(owner, board.id), lists[0].id), ['first', 'middle', 'last']);
  });

  it('refuses moving a card to a list on another board', async function otherBoard() {
    const { owner, workspace } = cast;
    const one = await createBoard(owner, workspace.id, { title: 'One' });
    const two = await createBoard(owner, workspace.id, { title: 'Two' });
    const listsOne = (await loadBoard(owner, one.id)).lists;
    const listsTwo = (await loadBoard(owner, two.id)).lists;
    const card = await createCard(owner, listsOne[0].id);
    const response = await owner.client.post(`/api/cards/${card.id}/move`, { token: owner.token, json: { listId: listsTwo[0].id, index: 0 } });
    assert.equal(response.status, 404);
  });

  it('adds, renames, reorders and deletes lists (deleting their cards)', async function lists() {
    const { member, workspace } = cast;
    const board = await createBoard(member, workspace.id, { defaultLists: false });
    const created = await member.client.post(`/api/boards/${board.id}/lists`, { token: member.token, json: { title: 'Backlog' } });
    assert.equal(created.status, 201);
    const second = await member.client.post(`/api/boards/${board.id}/lists`, { token: member.token, json: { title: 'Ideas', index: 0 } });
    let payload = await loadBoard(member, board.id);
    assert.deepEqual(payload.lists.map(function t(l) { return l.title; }), ['Ideas', 'Backlog']);

    await member.client.post(`/api/lists/${second.body.list.id}/move`, { token: member.token, json: { index: 1 } });
    await member.client.patch(`/api/lists/${created.body.list.id}`, { token: member.token, json: { title: 'Later' } });
    payload = await loadBoard(member, board.id);
    assert.deepEqual(payload.lists.map(function t(l) { return l.title; }), ['Later', 'Ideas']);

    await createCard(member, second.body.list.id);
    assert.equal((await member.client.delete(`/api/lists/${second.body.list.id}`, { token: member.token })).status, 204);
    assert.equal(await Card.countDocuments({ board: board.id }), 0);
    assert.equal(await List.countDocuments({ board: board.id }), 1);
  });

  it('unassigns a removed member from every card', async function removedMember() {
    const { owner, member, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const { lists } = await loadBoard(owner, board.id);
    const card = await createCard(owner, lists[0].id, { assignees: [member.user.id] });
    await owner.client.delete(`/api/workspaces/${workspace.id}/members/${member.user.id}`, { token: owner.token });
    const after = await owner.client.get(`/api/cards/${card.id}`, { token: owner.token });
    assert.deepEqual(after.body.card.assignees, []);
  });

  it('deletes a workspace with all its boards, lists and cards', async function cascade() {
    const { owner, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const { lists } = await loadBoard(owner, board.id);
    await createCard(owner, lists[0].id);
    await owner.client.delete(`/api/workspaces/${workspace.id}`, { token: owner.token });
    assert.equal(await Card.countDocuments(), 0);
    assert.equal(await List.countDocuments(), 0);
  });
});
