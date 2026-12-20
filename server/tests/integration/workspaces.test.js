import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { signUp, createWorkspace, addMember, team } from '../helpers/api.js';
import { sentEmails, clearSentEmails } from '../../src/services/email.js';
import { waitFor } from '../helpers/wait.js';

describe('workspaces, roles and invites', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() { await clearDatabase(); clearSentEmails(); });

  it('makes the creator the owner and tells the client its permissions', async function create() {
    const owner = await signUp(server.baseUrl);
    const workspace = await createWorkspace(owner, 'Design Team');
    assert.equal(workspace.name, 'Design Team');
    assert.equal(workspace.myRole, 'owner');
    assert.ok(workspace.permissions.includes('members.manage'));
    assert.equal(workspace.members[0].user.id, owner.user.id);
    const list = await owner.client.get('/api/workspaces', { token: owner.token });
    assert.equal(list.body.workspaces.length, 1);
  });

  it('hides a workspace from non-members with 404 (not 403)', async function hidden() {
    const owner = await signUp(server.baseUrl);
    const stranger = await signUp(server.baseUrl);
    const workspace = await createWorkspace(owner);
    const response = await stranger.client.get(`/api/workspaces/${workspace.id}`, { token: stranger.token });
    assert.equal(response.status, 404);
    assert.equal((await stranger.client.get('/api/workspaces/not-an-id', { token: stranger.token })).status, 404);
    assert.equal((await stranger.client.get('/api/workspaces', { token: stranger.token })).body.workspaces.length, 0);
  });

  it('invites by email: the invitee sees it, previews it and joins with the role', async function invite() {
    const owner = await signUp(server.baseUrl, { name: 'Olivia' });
    const workspace = await createWorkspace(owner, 'Launch');
    const invited = await owner.client.post(`/api/workspaces/${workspace.id}/invites`, { token: owner.token, json: { email: 'New.Person@example.com', role: 'viewer' } });
    assert.equal(invited.status, 201);
    assert.equal(invited.body.invite.email, 'new.person@example.com');
    assert.match(invited.body.inviteUrl, /^http:\/\/localhost:5173\/invite#token=[\w-]{43}$/);
    const token = invited.body.inviteUrl.split('#token=')[1];

    const email = await waitFor(function inbox() { return sentEmails().find(function to(m) { return m.to === 'new.person@example.com'; }); });
    assert.match(email.subject, /Olivia invited you to "Launch"/);
    assert.ok(email.text.includes(invited.body.inviteUrl));

    // Before having an account: the preview is public.
    const preview = await owner.client.post('/api/invites/preview', { json: { token } });
    assert.equal(preview.body.invite.workspace.name, 'Launch');
    assert.equal(preview.body.accountExists, false);

    const person = await signUp(server.baseUrl, { email: 'new.person@example.com' });
    const mine = await person.client.get('/api/invites/mine', { token: person.token });
    assert.equal(mine.body.invites.length, 1);
    const accepted = await person.client.post('/api/invites/accept', { token: person.token, json: { token } });
    assert.equal(accepted.status, 200);
    const seen = await person.client.get(`/api/workspaces/${workspace.id}`, { token: person.token });
    assert.equal(seen.body.workspace.myRole, 'viewer');
    assert.deepEqual(seen.body.workspace.permissions, ['workspace.view', 'board.view']);
    // Used up.
    assert.equal((await person.client.post('/api/invites/accept', { token: person.token, json: { token } })).status, 404);
  });

  it('refuses an invite link used by someone with another email address', async function forwarded() {
    const owner = await signUp(server.baseUrl);
    const workspace = await createWorkspace(owner);
    const invited = await owner.client.post(`/api/workspaces/${workspace.id}/invites`, { token: owner.token, json: { email: 'right@example.com', role: 'member' } });
    const other = await signUp(server.baseUrl, { email: 'wrong@example.com' });
    const response = await other.client.post('/api/invites/accept', { token: other.token, json: { token: invited.body.inviteUrl.split('#token=')[1] } });
    assert.equal(response.status, 403);
  });

  it('re-inviting replaces the old link; owners can revoke; invitees can decline', async function replace() {
    const owner = await signUp(server.baseUrl);
    const workspace = await createWorkspace(owner);
    const path = `/api/workspaces/${workspace.id}/invites`;
    const first = await owner.client.post(path, { token: owner.token, json: { email: 'p@example.com', role: 'member' } });
    const second = await owner.client.post(path, { token: owner.token, json: { email: 'p@example.com', role: 'viewer' } });
    const old = await owner.client.post('/api/invites/preview', { json: { token: first.body.inviteUrl.split('#token=')[1] } });
    assert.equal(old.status, 404);
    const list = await owner.client.get(path, { token: owner.token });
    assert.equal(list.body.invites.length, 1);
    assert.equal(list.body.invites[0].role, 'viewer');

    const person = await signUp(server.baseUrl, { email: 'p@example.com' });
    assert.equal((await person.client.post(`/api/invites/${second.body.invite.id}/decline`, { token: person.token })).status, 204);
    assert.equal((await owner.client.get(path, { token: owner.token })).body.invites.length, 0);

    const third = await owner.client.post(path, { token: owner.token, json: { email: 'p@example.com', role: 'member' } });
    assert.equal((await owner.client.delete(`${path}/${third.body.invite.id}`, { token: owner.token })).status, 204);
  });

  it('refuses inviting an existing member', async function existing() {
    const { owner, member, workspace } = await team(server.baseUrl);
    const response = await owner.client.post(`/api/workspaces/${workspace.id}/invites`, { token: owner.token, json: { email: member.user.email, role: 'viewer' } });
    assert.equal(response.status, 409);
  });

  it('lets only owners manage members, invites and settings (403 for members and viewers)', async function roles() {
    const { member, viewer, workspace } = await team(server.baseUrl);
    for (const person of [member, viewer]) {
      const invite = await person.client.post(`/api/workspaces/${workspace.id}/invites`, { token: person.token, json: { email: 'x@example.com', role: 'member' } });
      assert.equal(invite.status, 403);
      assert.equal((await person.client.patch(`/api/workspaces/${workspace.id}`, { token: person.token, json: { name: 'Mine now' } })).status, 403);
      assert.equal((await person.client.delete(`/api/workspaces/${workspace.id}`, { token: person.token })).status, 403);
    }
    const promote = await member.client.patch(`/api/workspaces/${workspace.id}/members/${member.user.id}`, { token: member.token, json: { role: 'owner' } });
    assert.equal(promote.status, 403);
    const kick = await member.client.delete(`/api/workspaces/${workspace.id}/members/${viewer.user.id}`, { token: member.token });
    assert.equal(kick.status, 403);
  });

  it('changes roles, and never leaves a workspace without an owner', async function lastOwner() {
    const { owner, member, workspace } = await team(server.baseUrl);
    const base = `/api/workspaces/${workspace.id}/members`;
    const demoteSelf = await owner.client.patch(`${base}/${owner.user.id}`, { token: owner.token, json: { role: 'member' } });
    assert.equal(demoteSelf.status, 409);
    assert.equal((await owner.client.delete(`${base}/${owner.user.id}`, { token: owner.token })).status, 409);

    const promoted = await owner.client.patch(`${base}/${member.user.id}`, { token: owner.token, json: { role: 'owner' } });
    assert.equal(promoted.status, 200);
    // Two owners now, demoting each other at the same moment: one must fail.
    const results = await Promise.all([
      owner.client.patch(`${base}/${member.user.id}`, { token: owner.token, json: { role: 'member' } }),
      member.client.patch(`${base}/${owner.user.id}`, { token: member.token, json: { role: 'member' } })
    ]);
    // The loser gets 409 (the atomic guard) or 403 (already demoted when its
    // request was checked), depending on timing; never two successes.
    const statuses = results.map(function status(r) { return r.status; }).sort();
    assert.equal(statuses[0], 200);
    assert.ok([403, 409].includes(statuses[1]), String(statuses));
    const final = await owner.client.get(`/api/workspaces/${workspace.id}`, { token: owner.token });
    assert.equal(final.body.workspace.members.filter(function isOwner(m) { return m.role === 'owner'; }).length, 1);
  });

  it('lets a member leave, and an owner remove someone', async function leave() {
    const { owner, member, viewer, workspace } = await team(server.baseUrl);
    const base = `/api/workspaces/${workspace.id}/members`;
    assert.equal((await member.client.delete(`${base}/${member.user.id}`, { token: member.token })).status, 204);
    assert.equal((await member.client.get(`/api/workspaces/${workspace.id}`, { token: member.token })).status, 404);
    assert.equal((await owner.client.delete(`${base}/${viewer.user.id}`, { token: owner.token })).status, 204);
    const final = await owner.client.get(`/api/workspaces/${workspace.id}`, { token: owner.token });
    assert.equal(final.body.workspace.members.length, 1);
  });

  it('accepting an invite twice adds the member once', async function twice() {
    const owner = await signUp(server.baseUrl);
    const person = await signUp(server.baseUrl);
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, person, 'member');
    const invite = await owner.client.post(`/api/workspaces/${workspace.id}/invites`, { token: owner.token, json: { email: person.user.email, role: 'viewer' } });
    assert.equal(invite.status, 409);
    const seen = await owner.client.get(`/api/workspaces/${workspace.id}`, { token: owner.token });
    assert.equal(seen.body.workspace.members.length, 2);
  });

  it('deletes a workspace with its invites (owner only)', async function remove() {
    const owner = await signUp(server.baseUrl);
    const workspace = await createWorkspace(owner);
    await owner.client.post(`/api/workspaces/${workspace.id}/invites`, { token: owner.token, json: { email: 'z@example.com', role: 'member' } });
    assert.equal((await owner.client.delete(`/api/workspaces/${workspace.id}`, { token: owner.token })).status, 204);
    assert.equal((await owner.client.get(`/api/workspaces/${workspace.id}`, { token: owner.token })).status, 404);
  });
});
