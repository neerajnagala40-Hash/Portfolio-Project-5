import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/app/store.js';
import authReducer, { login, logout, restoreSession, sessionExpired, sessionRefreshed } from '../src/features/auth/authSlice.js';
import { createWorkspace, createInvite, removeMember, fetchWorkspace, selectAllWorkspaces, selectOwnerCount, selectWorkspaceInvites } from '../src/features/workspaces/workspacesSlice.js';
import { fetchBoards, createBoard, makeSelectBoardsForWorkspace } from '../src/features/boards/boardsSlice.js';

const session = { user: { id: 'u1', name: 'Ann', email: 'ann@example.com' }, accessToken: 'jwt', expiresIn: 900 };

function workspace(overrides = {}) {
  return {
    id: 'w1', name: 'Team', myRole: 'owner', permissions: ['members.manage'], memberCount: 2,
    members: [{ user: { id: 'u1', name: 'Ann' }, role: 'owner' }, { user: { id: 'u2', name: 'Ben' }, role: 'member' }],
    ...overrides
  };
}

describe('auth slice', function suite() {
  it('starts unknown, so protected pages wait instead of flashing the login page', function initial() {
    const state = authReducer(undefined, { type: 'init' });
    assert.equal(state.status, 'unknown');
    assert.equal(authReducer(state, { type: restoreSession.pending.type }).status, 'checking');
  });

  it('keeps the access token in memory after login and refresh', function signedIn() {
    let state = authReducer(undefined, { type: login.fulfilled.type, payload: session });
    assert.equal(state.status, 'authenticated');
    assert.equal(state.accessToken, 'jwt');
    assert.ok(state.expiresAt > Date.now());
    state = authReducer(state, sessionRefreshed({ ...session, accessToken: 'jwt2' }));
    assert.equal(state.accessToken, 'jwt2');
  });

  it('marks an expired session (to explain it) but not a first visit', function expiry() {
    const signedIn = authReducer(undefined, { type: login.fulfilled.type, payload: session });
    const expired = authReducer(signedIn, sessionExpired());
    assert.equal(expired.status, 'anonymous');
    assert.equal(expired.accessToken, null);
    assert.equal(expired.expired, true);
    const firstVisit = authReducer(undefined, { type: restoreSession.rejected.type });
    assert.equal(firstVisit.expired, false);
  });
});

describe('store reset on logout', function suite() {
  it('forgets every workspace and board when the user logs out', function reset() {
    const store = createStore();
    store.dispatch({ type: login.fulfilled.type, payload: session });
    store.dispatch({ type: createWorkspace.fulfilled.type, payload: workspace() });
    store.dispatch({ type: createBoard.fulfilled.type, payload: { id: 'b1', workspace: 'w1', title: 'B', createdAt: '2026-01-01' } });
    assert.equal(selectAllWorkspaces(store.getState()).length, 1);
    store.dispatch({ type: logout.fulfilled.type });
    const state = store.getState();
    assert.equal(selectAllWorkspaces(state).length, 0);
    assert.equal(state.boards.ids.length, 0);
    assert.equal(state.auth.status, 'anonymous');
  });
});

describe('workspaces slice', function suite() {
  it('counts owners, replaces re-invites and drops removed members', function members() {
    const store = createStore();
    store.dispatch({ type: createWorkspace.fulfilled.type, payload: workspace() });
    assert.equal(selectOwnerCount(store.getState(), 'w1'), 1);

    store.dispatch({ type: createInvite.fulfilled.type, payload: { workspaceId: 'w1', invite: { id: 'i1', email: 'x@y.z', role: 'member' } } });
    store.dispatch({ type: createInvite.fulfilled.type, payload: { workspaceId: 'w1', invite: { id: 'i2', email: 'x@y.z', role: 'viewer' } } });
    assert.deepEqual(selectWorkspaceInvites(store.getState(), 'w1').map(function id(i) { return i.id; }), ['i2']);

    store.dispatch({ type: removeMember.fulfilled.type, payload: { workspaceId: 'w1', userId: 'u2', leaving: false } });
    assert.equal(store.getState().workspaces.entities.w1.memberCount, 1);
    store.dispatch({ type: removeMember.fulfilled.type, payload: { workspaceId: 'w1', userId: 'u1', leaving: true } });
    assert.equal(store.getState().workspaces.entities.w1, undefined);
  });

  it('remembers a 404 and forgets the cached workspace', function notFound() {
    const store = createStore();
    store.dispatch({ type: createWorkspace.fulfilled.type, payload: workspace() });
    store.dispatch({ type: fetchWorkspace.rejected.type, meta: { arg: 'w1' }, payload: { status: 404, message: 'Not found' } });
    assert.equal(store.getState().workspaces.loadErrors.w1.status, 404);
    assert.equal(store.getState().workspaces.entities.w1, undefined);
  });
});

describe('boards slice', function suite() {
  it('replaces one workspace\'s boards without touching another\'s, with a memoised selector', function boards() {
    const store = createStore();
    store.dispatch({ type: fetchBoards.fulfilled.type, payload: { workspaceId: 'w1', boards: [{ id: 'a', workspace: 'w1', createdAt: '1' }, { id: 'b', workspace: 'w1', createdAt: '2' }] } });
    store.dispatch({ type: fetchBoards.fulfilled.type, payload: { workspaceId: 'w2', boards: [{ id: 'c', workspace: 'w2', createdAt: '3' }] } });
    store.dispatch({ type: fetchBoards.fulfilled.type, payload: { workspaceId: 'w1', boards: [{ id: 'b', workspace: 'w1', createdAt: '2' }] } });
    const select = makeSelectBoardsForWorkspace();
    const first = select(store.getState(), 'w1');
    assert.deepEqual(first.map(function id(b) { return b.id; }), ['b']);
    assert.equal(select(store.getState(), 'w1'), first, 'same array while nothing changed');
    assert.deepEqual(select(store.getState(), 'w2').map(function id(b) { return b.id; }), ['c']);
  });
});
