import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createStore } from '../src/app/store.js';
import { createSocketMiddleware } from '../src/app/socketMiddleware.js';
import { login, logout } from '../src/features/auth/authSlice.js';
import { loadBoard, boardClosed } from '../src/features/boards/boardSlice.js';

// Stands in for a socket.io-client socket: records what the app sends and
// lets the test play the server's part.
class FakeSocket extends EventEmitter {
  constructor(getToken) {
    super();
    this.getToken = getToken;
    this.connected = false;
    this.id = 'sock-1';
    this.sent = [];
  }
  connect() { this.connected = true; this.tokenUsed = this.getToken(); super.emit('connect'); }
  disconnect() { this.connected = false; super.emit('disconnect', 'io client disconnect'); }
  emit(event, data, ack) {
    this.sent.push({ event, data });
    if (event === 'board:join' && ack) ack({ ok: true, users: [{ id: 'u1', name: 'Ann' }] });
  }
  serverSends(event, data) { super.emit(event, data); }
  drop() { this.connected = false; super.emit('disconnect', 'transport close'); }
}

function setup() {
  let socket;
  const middleware = createSocketMiddleware(function create(getToken) { socket = new FakeSocket(getToken); return socket; });
  const store = createStore({ middleware: [middleware] });
  return { store, socket: function current() { return socket; } };
}

function signIn(store) {
  store.dispatch({ type: login.fulfilled.type, payload: { user: { id: 'u1', name: 'Ann' }, accessToken: 'token-1', expiresAt: null } });
}

function openBoard(store, boardId = 'b1') {
  store.dispatch({ type: loadBoard.pending.type, meta: { arg: boardId } });
  store.dispatch({
    type: loadBoard.fulfilled.type, meta: { arg: boardId },
    payload: { board: { id: boardId, version: 1 }, workspace: { id: 'w1' }, members: [], myRole: 'owner', permissions: [], lists: [{ id: 'l1', position: 1024, version: 1 }], cards: [] }
  });
}

describe('socket middleware', function suite() {
  it('connects with the current token after sign-in, and joins the open board', function connect() {
    const { store, socket } = setup();
    assert.equal(socket(), undefined);
    signIn(store);
    assert.equal(socket().tokenUsed, 'token-1');
    assert.equal(store.getState().presence.connection, 'connected');
    openBoard(store);
    assert.deepEqual(socket().sent[0], { event: 'board:join', data: { boardId: 'b1' } });
    assert.deepEqual(store.getState().presence.users, [{ id: 'u1', name: 'Ann' }]);
  });

  it('turns server messages into store updates', function messages() {
    const { store, socket } = setup();
    signIn(store);
    openBoard(store);
    socket().serverSends('board:event', { boardId: 'b1', type: 'card.created', payload: { card: { id: 'c1', list: 'l1', position: 1024, version: 1, title: 'Live' } } });
    assert.equal(store.getState().board.cards.entities.c1.title, 'Live');
    socket().serverSends('workspace:removed', { workspaceId: 'w1' });
    assert.equal(store.getState().board.status, 'removed');
  });

  it('leaves the board when it closes, shows reconnecting, and reloads the board after reconnecting', function lifecycle() {
    const { store, socket } = setup();
    signIn(store);
    openBoard(store);
    socket().drop();
    assert.equal(store.getState().presence.connection, 'reconnecting');
    socket().sent = [];
    socket().connect();
    // Rejoined, and a reload of the board was started to catch up.
    assert.deepEqual(socket().sent[0], { event: 'board:join', data: { boardId: 'b1' } });
    assert.equal(store.getState().board.status, 'loading');
    store.dispatch(boardClosed());
    assert.deepEqual(socket().sent.at(-1), { event: 'board:leave', data: { boardId: 'b1' } });
  });

  it('disconnects on logout', function signOut() {
    const { store, socket } = setup();
    signIn(store);
    store.dispatch({ type: logout.fulfilled.type });
    assert.equal(socket().connected, false);
    assert.equal(store.getState().presence.connection, 'offline');
  });
});
