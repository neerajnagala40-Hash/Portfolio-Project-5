import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createStore } from '../src/app/store.js';
import { loadBoard, boardEventReceived, moveCard, deleteCard, groupCardsByList, selectCards, selectLists } from '../src/features/boards/boardSlice.js';
import { fetchComments, postComment } from '../src/features/cards/commentsSlice.js';
import { selectCommentsForCard } from '../src/features/cards/commentsSlice.js';
import { dueStatus, toLocalInput, fromLocalInput, timeAgo } from '../src/lib/dates.js';

function card(id, list, position, version = 1, extra = {}) {
  return { id, list, position, version, title: id, commentCount: 0, ...extra };
}

function loadedStore() {
  const store = createStore();
  store.dispatch({ type: loadBoard.pending.type, meta: { arg: 'b1' } });
  store.dispatch({
    type: loadBoard.fulfilled.type,
    meta: { arg: 'b1' },
    payload: {
      board: { id: 'b1', title: 'B', version: 1 }, workspace: { id: 'w1' }, myRole: 'member', permissions: ['card.write'],
      members: [{ user: { id: 'u1', name: 'Ann' }, role: 'owner' }],
      lists: [{ id: 'l1', position: 1024, version: 1 }, { id: 'l2', position: 2048, version: 1 }],
      cards: [card('a', 'l1', 1024), card('b', 'l1', 2048), card('c', 'l2', 1024)]
    }
  });
  return store;
}

function event(type, payload) {
  return boardEventReceived({ boardId: 'b1', type, payload });
}

describe('board slice', function suite() {
  it('loads lists and cards sorted by position', function load() {
    const store = loadedStore();
    assert.deepEqual(selectLists(store.getState()).map(function id(l) { return l.id; }), ['l1', 'l2']);
    const groups = groupCardsByList(selectCards(store.getState()), selectLists(store.getState()));
    assert.deepEqual(groups.get('l1').map(function id(c) { return c.id; }), ['a', 'b']);
  });

  it('applies a move from the server, and ignores an older event that arrives late', function versions() {
    const store = loadedStore();
    store.dispatch({ type: moveCard.fulfilled.type, payload: { card: card('a', 'l2', 2048, 3), reordered: null } });
    // A stale "updated" (version 2) delivered after the move (version 3).
    store.dispatch(event('card.updated', { card: card('a', 'l1', 1024, 2) }));
    const a = store.getState().board.cards.entities.a;
    assert.equal(a.list, 'l2');
    assert.equal(a.version, 3);
  });

  it('applies a rebalance to every sibling', function rebalance() {
    const store = loadedStore();
    store.dispatch(event('card.moved', { card: card('b', 'l1', 1024, 2), reordered: [{ id: 'b', position: 1024 }, { id: 'a', position: 2048 }] }));
    const groups = groupCardsByList(selectCards(store.getState()), selectLists(store.getState()));
    assert.deepEqual(groups.get('l1').map(function id(c) { return c.id; }), ['b', 'a']);
  });

  it('never resurrects a deleted card from a late event', function tombstone() {
    const store = loadedStore();
    store.dispatch({ type: deleteCard.fulfilled.type, payload: { cardId: 'a' } });
    store.dispatch(event('card.updated', { card: card('a', 'l1', 1024, 9) }));
    assert.equal(store.getState().board.cards.entities.a, undefined);
  });

  it('removes a deleted list with its cards, and ignores other boards\' events', function lists() {
    const store = loadedStore();
    store.dispatch(boardEventReceived({ boardId: 'other', type: 'card.deleted', payload: { cardId: 'c' } }));
    assert.ok(store.getState().board.cards.entities.c);
    store.dispatch(event('list.deleted', { listId: 'l1' }));
    assert.deepEqual(selectCards(store.getState()).map(function id(c) { return c.id; }), ['c']);
  });

  it('keeps comment counts and loaded comment lists in step with live events', function comments() {
    const store = loadedStore();
    store.dispatch({ type: fetchComments.pending.type, meta: { arg: { cardId: 'a' } } });
    store.dispatch({ type: fetchComments.fulfilled.type, payload: { cardId: 'a', page: 1, comments: [], meta: { total: 0, hasNextPage: false } } });
    const comment = { id: 'k1', text: 'Hi', card: 'a' };
    store.dispatch(event('comment.created', { cardId: 'a', comment, commentCount: 1 }));
    // The same comment also comes back in the poster's own HTTP response: counted once.
    store.dispatch({ type: postComment.fulfilled.type, payload: { cardId: 'a', comment, commentCount: 1 } });
    assert.equal(selectCommentsForCard(store.getState(), 'a').items.length, 1);
    assert.equal(store.getState().board.cards.entities.a.commentCount, 1);
  });

  it('marks the board deleted when someone deletes it', function deleted() {
    const store = loadedStore();
    store.dispatch(event('board.deleted', { boardId: 'b1' }));
    assert.equal(store.getState().board.status, 'deleted');
  });
});

describe('shared pure code', function suite() {
  it('uses exactly the server\'s position and card-field rules', function identical() {
    for (const file of ['positions.js', 'card-fields.js']) {
      const client = fs.readFileSync(new URL(`../src/lib/${file}`, import.meta.url), 'utf8');
      const server = fs.readFileSync(new URL(`../../server/src/lib/${file}`, import.meta.url), 'utf8');
      assert.equal(client, server, `${file} differs between client and server`);
    }
  });
});

describe('dates', function suite() {
  const now = Date.parse('2026-06-10T12:00:00Z');
  it('classifies due dates', function status() {
    assert.equal(dueStatus({ dueDate: null }, now), null);
    assert.equal(dueStatus({ dueDate: '2026-06-09T12:00:00Z' }, now), 'overdue');
    assert.equal(dueStatus({ dueDate: '2026-06-09T12:00:00Z', done: true }, now), 'done');
    assert.equal(dueStatus({ dueDate: '2026-06-10T15:00:00Z' }, now), 'today');
    // Under 24 hours away but tomorrow (in most time zones): not "today".
    assert.equal(dueStatus({ dueDate: new Date(now + 23 * 3600_000).toISOString() }, now), new Date(now + 23 * 3600_000).toDateString() === new Date(now).toDateString() ? 'today' : 'soon');
    assert.equal(dueStatus({ dueDate: '2026-06-12T12:00:00Z' }, now), 'soon');
    assert.equal(dueStatus({ dueDate: '2026-07-01T12:00:00Z' }, now), 'later');
  });

  it('round-trips the datetime-local input value', function roundTrip() {
    const iso = '2026-06-10T09:30:00.000Z';
    assert.equal(fromLocalInput(toLocalInput(iso)), iso);
    assert.equal(fromLocalInput(''), null);
  });

  it('says how long ago', function ago() {
    assert.equal(timeAgo(now - 10_000, now), 'just now');
    assert.equal(timeAgo(now - 5 * 60_000, now), '5 min ago');
    assert.equal(timeAgo(now - 3 * 3600_000, now), '3 h ago');
  });
});

describe('card editing helpers', async function suite() {
  const { cardChanges } = await import('../src/features/cards/card-changes.js');
  const { checklistReducer, initialChecklistState, checklistProgress } = await import('../src/features/cards/checklist-reducer.js');
  const base = { title: 'Fix login', description: '', priority: 'medium', dueDate: null, assignees: ['u1'], labels: [{ name: 'bug', color: 'red' }] };
  const unchanged = { title: 'Fix login ', description: '', priority: 'medium', dueDate: '', assignees: ['u1'], labels: [{ name: 'bug', color: 'red' }] };

  it('sends nothing when nothing changed', function none() {
    assert.deepEqual(cardChanges(base, unchanged), {});
  });

  it('sends only the changed fields', function some() {
    const changes = cardChanges(base, { ...unchanged, priority: 'high', assignees: [], labels: [] });
    assert.deepEqual(changes, { priority: 'high', assignees: [], labels: [] });
  });

  it('tracks the checklist editor state', function reducer() {
    let state = checklistReducer(initialChecklistState, { type: 'draft', text: 'Write tests' });
    assert.equal(state.draft, 'Write tests');
    state = checklistReducer(state, { type: 'added' });
    assert.equal(state.draft, '');
    state = checklistReducer(state, { type: 'edit', item: { id: 'i1', text: 'Old' } });
    assert.deepEqual([state.editingId, state.editText], ['i1', 'Old']);
    state = checklistReducer(state, { type: 'stopEditing' });
    assert.equal(state.editingId, null);
    assert.deepEqual(checklistProgress([{ done: true }, { done: false }, { done: false }, { done: true }]), { done: 2, total: 4, percent: 50 });
  });
});
