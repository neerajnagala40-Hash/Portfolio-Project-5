// Two (or three) real Socket.io clients against the real server: what one
// person does over REST must reach the others, and only the right others.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { signUp, team } from '../helpers/api.js';
import { createBoard, loadBoard, createCard } from '../helpers/boards.js';
import { attachSockets, detachSockets } from '../../src/sockets/index.js';

describe('live updates (Socket.io)', function suite() {
  let server;
  let cast;
  let sockets = [];

  before(async function start() {
    server = await startTestServer({ attach: attachSockets, detach: detachSockets });
  });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    cast = await team(server.baseUrl);
  });
  afterEach(function disconnectAll() {
    for (const socket of sockets) socket.disconnect();
    sockets = [];
  });

  function open(token) {
    return new Promise(function connectSocket(resolve, reject) {
      const socket = connect(server.baseUrl, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
      sockets.push(socket);
      socket.on('connect', function ready() { resolve(socket); });
      socket.on('connect_error', reject);
    });
  }

  function join(socket, boardId) {
    return socket.timeout(2000).emitWithAck('board:join', { boardId });
  }

  // Resolves with the next matching message, or rejects after `ms`.
  function next(socket, event, match = function any() { return true; }, ms = 2000) {
    return new Promise(function wait(resolve, reject) {
      const timer = setTimeout(function timeout() { socket.off(event, handler); reject(new Error(`no ${event} within ${ms} ms`)); }, ms);
      function handler(message) {
        if (!match(message)) return;
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(message);
      }
      socket.on(event, handler);
    });
  }

  // Proves that nothing matching arrives within `ms`.
  async function nothing(socket, event, match, ms = 400) {
    await assert.rejects(next(socket, event, match, ms), /no /);
  }

  it('refuses a connection without a valid token', async function auth() {
    await assert.rejects(open('not-a-token'), /AUTH_INVALID/);
    await assert.rejects(new Promise(function noToken(resolve, reject) {
      const socket = connect(server.baseUrl, { transports: ['websocket'], reconnection: false, forceNew: true });
      sockets.push(socket);
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
    }), /AUTH_REQUIRED/);
  });

  it('only lets workspace members join a board room', async function membership() {
    const { owner, viewer, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const outsider = await signUp(server.baseUrl, { email: 'out@example.com' });
    const outsiderSocket = await open(outsider.token);
    assert.deepEqual(await join(outsiderSocket, board.id), { ok: false, error: 'NOT_FOUND' });
    assert.deepEqual(await join(outsiderSocket, 'garbage'), { ok: false, error: 'NOT_FOUND' });
    const viewerSocket = await open(viewer.token);
    const joined = await join(viewerSocket, board.id);
    assert.equal(joined.ok, true);
    assert.deepEqual(joined.users.map(function n(u) { return u.id; }), [viewer.user.id]);
  });

  it('sends a change to everyone on the board except the tab that made it, and the activity row to all', async function relay() {
    const { owner, member, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const { lists } = await loadBoard(owner, board.id);
    const ownerSocket = await open(owner.token);
    const memberSocket = await open(member.token);
    await join(ownerSocket, board.id);
    await join(memberSocket, board.id);

    const memberHears = next(memberSocket, 'board:event', function card(m) { return m.type === 'card.created'; });
    const memberActivity = next(memberSocket, 'activity:created');
    const ownerActivity = next(ownerSocket, 'activity:created');
    const response = await owner.client.post(`/api/lists/${lists[0].id}/cards`, {
      token: owner.token, json: { title: 'Live card' }, headers: { 'x-socket-id': ownerSocket.id }
    });
    assert.equal(response.status, 201);
    const event = await memberHears;
    assert.equal(event.payload.card.title, 'Live card');
    assert.equal(event.actor.id, owner.user.id);
    assert.match((await memberActivity).activity.summary, /Live card/);
    await ownerActivity;
    await nothing(ownerSocket, 'board:event', function card(m) { return m.type === 'card.created'; });
  });

  it('does not leak one board\'s changes to another board\'s room', async function isolation() {
    const { owner, member, workspace } = cast;
    const boardA = await createBoard(owner, workspace.id, { title: 'A' });
    const boardB = await createBoard(owner, workspace.id, { title: 'B' });
    const memberSocket = await open(member.token);
    await join(memberSocket, boardB.id);
    const { lists } = await loadBoard(owner, boardA.id);
    await createCard(owner, lists[0].id, { title: 'Secret' });
    await nothing(memberSocket, 'board:event');
  });

  it('shows presence: joins and the last tab leaving', async function presenceUpdates() {
    const { owner, member, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const ownerSocket = await open(owner.token);
    await join(ownerSocket, board.id);
    const memberSocket = await open(member.token);
    const seesMember = next(ownerSocket, 'presence', function two(m) { return m.users.length === 2; });
    await join(memberSocket, board.id);
    await seesMember;
    const seesLeave = next(ownerSocket, 'presence', function one(m) { return m.users.length === 1; });
    memberSocket.disconnect();
    assert.deepEqual((await seesLeave).users.map(function n(u) { return u.id; }), [owner.user.id]);
  });

  it('removes a member from the room the moment they are removed from the workspace', async function kick() {
    const { owner, member, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const { lists } = await loadBoard(owner, board.id);
    const memberSocket = await open(member.token);
    await join(memberSocket, board.id);
    const removed = next(memberSocket, 'workspace:removed');
    const response = await owner.client.delete(`/api/workspaces/${workspace.id}/members/${member.user.id}`, { token: owner.token });
    assert.equal(response.status, 204);
    assert.equal((await removed).workspaceId, workspace.id);
    await createCard(owner, lists[0].id, { title: 'After removal' });
    await nothing(memberSocket, 'board:event');
    // And they can't simply join again.
    assert.equal((await join(memberSocket, board.id)).ok, false);
  });

  it('tells everyone on a board when it is deleted, including the deleter\'s tab', async function deleted() {
    const { owner, member, workspace } = cast;
    const board = await createBoard(owner, workspace.id);
    const ownerSocket = await open(owner.token);
    const memberSocket = await open(member.token);
    await join(ownerSocket, board.id);
    await join(memberSocket, board.id);
    const both = Promise.all([ownerSocket, memberSocket].map(function hear(s) {
      return next(s, 'board:event', function del(m) { return m.type === 'board.deleted'; });
    }));
    const response = await owner.client.delete(`/api/boards/${board.id}`, { token: owner.token, headers: { 'x-socket-id': ownerSocket.id } });
    assert.equal(response.status, 204);
    await both;
  });

  it('tells members when workspace roles change, so their screens refresh permissions', async function roleChange() {
    const { owner, viewer, workspace } = cast;
    const viewerSocket = await open(viewer.token);
    const changed = next(viewerSocket, 'workspace:changed');
    await owner.client.patch(`/api/workspaces/${workspace.id}/members/${viewer.user.id}`, { token: owner.token, json: { role: 'member' } });
    assert.deepEqual(await changed, { workspaceId: workspace.id, reason: 'members' });
  });
});
