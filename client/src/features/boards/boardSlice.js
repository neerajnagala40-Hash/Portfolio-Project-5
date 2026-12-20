// The open board: its lists, cards and members. HTTP responses and socket
// events both go through the same "apply from server" functions, which keep
// whichever copy has the higher version. So an event that arrives late (an
// older version) never overwrites a newer state, whatever the order.
import { createSlice, createEntityAdapter, createSelector } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';
import { compareByPosition } from '../../lib/positions.js';
import { updateBoard } from './boardsSlice.js';

export const loadBoard = apiThunk('board/load', async function load(boardId) {
  return (await http.get(`/boards/${boardId}`)).data;
});
export const createList = apiThunk('board/createList', async function createList({ boardId, title }) {
  return (await http.post(`/boards/${boardId}/lists`, { title })).data;
});
export const renameList = apiThunk('board/renameList', async function renameList({ listId, title }) {
  return (await http.patch(`/lists/${listId}`, { title })).data;
});
export const moveList = apiThunk('board/moveList', async function moveList({ listId, index }) {
  return (await http.post(`/lists/${listId}/move`, { index })).data;
});
export const deleteList = apiThunk('board/deleteList', async function deleteList(listId) {
  await http.delete(`/lists/${listId}`);
  return { listId };
});
export const createCard = apiThunk('board/createCard', async function createCard({ listId, ...fields }) {
  return (await http.post(`/lists/${listId}/cards`, fields)).data;
});
export const updateCard = apiThunk('board/updateCard', async function updateCard({ cardId, ...changes }) {
  return (await http.patch(`/cards/${cardId}`, changes)).data;
});
export const moveCard = apiThunk('board/moveCard', async function moveCard({ cardId, listId, index }) {
  return (await http.post(`/cards/${cardId}/move`, { listId, index })).data;
});
export const deleteCard = apiThunk('board/deleteCard', async function deleteCard(cardId) {
  await http.delete(`/cards/${cardId}`);
  return { cardId };
});
export const addChecklistItem = apiThunk('board/addChecklistItem', async function addItem({ cardId, text }) {
  return (await http.post(`/cards/${cardId}/checklist`, { text })).data;
});
export const updateChecklistItem = apiThunk('board/updateChecklistItem', async function updateItem({ cardId, itemId, ...changes }) {
  return (await http.patch(`/cards/${cardId}/checklist/${itemId}`, changes)).data;
});
export const removeChecklistItem = apiThunk('board/removeChecklistItem', async function removeItem({ cardId, itemId }) {
  return (await http.delete(`/cards/${cardId}/checklist/${itemId}`)).data;
});
export const uploadAttachment = apiThunk('board/uploadAttachment', async function upload({ cardId, file }) {
  const form = new FormData();
  form.append('file', file);
  // No Content-Type header: the browser adds multipart/form-data with its boundary.
  return (await http.post(`/cards/${cardId}/attachments`, form, { timeout: 60_000 })).data;
});
export const deleteAttachment = apiThunk('board/deleteAttachment', async function remove({ cardId, attachmentId }) {
  return (await http.delete(`/cards/${cardId}/attachments/${attachmentId}`)).data;
});

const listsAdapter = createEntityAdapter({ sortComparer: compareByPosition });
const cardsAdapter = createEntityAdapter({ sortComparer: compareByPosition });

function emptyBoard() {
  return {
    boardId: null,
    status: 'idle',
    error: null,
    board: null,
    workspace: null,
    members: [],
    myRole: null,
    permissions: [],
    lists: listsAdapter.getInitialState(),
    cards: cardsAdapter.getInitialState(),
    // Ids deleted while this board is open: a late "updated" event for one
    // of them must not bring it back.
    deleted: {}
  };
}

// Keeps the copy with the higher version (ties: the incoming one, which is
// at least as new). setOne replaces the whole object: the server always
// sends complete objects, never partial ones.
function setIfNewer(adapter, collection, deleted, item) {
  if (!item || deleted[item.id]) return;
  const existing = collection.entities[item.id];
  if (existing && existing.version > item.version) return;
  adapter.setOne(collection, item);
}

// After a rebalance the server sends every sibling's new position.
function applyReordered(adapter, collection, reordered) {
  if (!Array.isArray(reordered)) return;
  adapter.updateMany(collection, reordered
    .filter(function known(entry) { return collection.entities[entry.id]; })
    .map(function change(entry) { return { id: entry.id, changes: { position: entry.position } }; }));
}

export function applyCard(state, payload) {
  setIfNewer(cardsAdapter, state.cards, state.deleted, payload.card);
  applyReordered(cardsAdapter, state.cards, payload.reordered);
}

export function applyList(state, payload) {
  setIfNewer(listsAdapter, state.lists, state.deleted, payload.list);
  applyReordered(listsAdapter, state.lists, payload.reordered);
}

function removeCard(state, cardId) {
  state.deleted[cardId] = true;
  cardsAdapter.removeOne(state.cards, cardId);
}

function removeList(state, listId) {
  state.deleted[listId] = true;
  listsAdapter.removeOne(state.lists, listId);
  const cardIds = state.cards.ids.filter(function inList(id) { return state.cards.entities[id].list === listId; });
  for (const id of cardIds) state.deleted[id] = true;
  cardsAdapter.removeMany(state.cards, cardIds);
}

// One reducer for every change pushed by the server (Phase 6 socket events
// use it; HTTP responses use the same helpers above).
export function applyBoardEvent(state, event) {
  if (!state.boardId || event.boardId !== state.boardId) return;
  const { type, payload } = event;
  switch (type) {
    case 'board.updated':
      if (!state.board || payload.board.version >= state.board.version) state.board = payload.board;
      break;
    case 'board.deleted':
      state.status = 'deleted';
      break;
    case 'list.created':
    case 'list.updated':
    case 'list.moved':
      applyList(state, payload);
      break;
    case 'list.deleted':
      removeList(state, payload.listId);
      break;
    case 'card.created':
    case 'card.updated':
    case 'card.moved':
      applyCard(state, payload);
      break;
    case 'card.deleted':
      removeCard(state, payload.cardId);
      break;
    case 'comment.created':
    case 'comment.deleted': {
      const card = state.cards.entities[payload.cardId];
      if (card) card.commentCount = payload.commentCount;
      break;
    }
    default:
      break;
  }
}

const boardSlice = createSlice({
  name: 'board',
  initialState: emptyBoard(),
  reducers: {
    boardEventReceived: function received(state, action) { applyBoardEvent(state, action.payload); },
    boardClosed: function closed() { return emptyBoard(); },
    // Removed from the workspace, or the workspace was deleted (socket).
    boardAccessLost: function lost(state, action) { if (state.boardId) state.status = action.payload; },
    // Members changed in the workspace (socket): refreshed list from the server.
    membersReplaced: function members(state, action) { state.members = action.payload; }
  },
  extraReducers: function build(builder) {
    builder
      .addCase(loadBoard.pending, function loading(state, action) {
        if (state.boardId !== action.meta.arg) Object.assign(state, emptyBoard(), { boardId: action.meta.arg });
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadBoard.fulfilled, function loaded(state, action) {
        if (state.boardId !== action.meta.arg) return;
        const data = action.payload;
        state.status = 'succeeded';
        state.board = data.board;
        state.workspace = data.workspace;
        state.members = data.members;
        state.myRole = data.myRole;
        state.permissions = data.permissions;
        listsAdapter.setAll(state.lists, data.lists);
        cardsAdapter.setAll(state.cards, data.cards);
        state.deleted = {};
      })
      .addCase(loadBoard.rejected, function failed(state, action) {
        if (state.boardId !== action.meta.arg) return;
        state.status = 'failed';
        state.error = action.payload;
      })
      .addCase(updateBoard.fulfilled, function boardUpdated(state, action) {
        if (state.board && state.board.id === action.payload.id) state.board = action.payload;
      })
      .addCase(createList.fulfilled, function listCreated(state, action) { applyList(state, action.payload); })
      .addCase(renameList.fulfilled, function listRenamed(state, action) { applyList(state, action.payload); })
      .addCase(moveList.fulfilled, function listMoved(state, action) { applyList(state, action.payload); })
      .addCase(deleteList.fulfilled, function listDeleted(state, action) { removeList(state, action.payload.listId); })
      .addCase(deleteCard.fulfilled, function cardDeleted(state, action) { removeCard(state, action.payload.cardId); });

    // Every thunk that answers with { card, reordered? }.
    for (const thunk of [createCard, updateCard, moveCard, addChecklistItem, updateChecklistItem, removeChecklistItem, uploadAttachment, deleteAttachment]) {
      builder.addCase(thunk.fulfilled, function cardFromServer(state, action) { applyCard(state, action.payload); });
    }

    // My own comments (the socket event skips the tab that sent it). Matched
    // by type: importing the comments slice here would be a circular import.
    builder.addMatcher(function isCommentPosted(action) { return action.type === 'comments/post/fulfilled'; }, function posted(state, action) {
      const card = state.cards.entities[action.payload.cardId];
      if (card) card.commentCount = action.payload.commentCount;
    });
    builder.addMatcher(function isCommentRemoved(action) { return action.type === 'comments/remove/fulfilled'; }, function removed(state, action) {
      const card = state.cards.entities[action.payload.cardId];
      if (card && card.commentCount > 0) card.commentCount -= 1;
    });
  }
});

export const { boardEventReceived, boardClosed, boardAccessLost, membersReplaced } = boardSlice.actions;
export default boardSlice.reducer;

const listSelectors = listsAdapter.getSelectors(function lists(state) { return state.board.lists; });
const cardSelectors = cardsAdapter.getSelectors(function cards(state) { return state.board.cards; });

export function selectBoardState(state) { return state.board; }
export const selectLists = listSelectors.selectAll;
export const selectCards = cardSelectors.selectAll;
export const selectCardById = cardSelectors.selectById;
export function selectBoardPermissions(state) { return state.board.permissions; }

// Members who can be assigned (owners and members, as the server requires).
export const selectAssignableMembers = createSelector([function members(state) { return state.board.members; }], function assignable(members) {
  return members.filter(function canEdit(m) { return m.role === 'owner' || m.role === 'member'; });
});

// userId → user, for avatars on cards (a Map: O(1) per assignee).
export const selectMemberMap = createSelector([function members(state) { return state.board.members; }], function byId(members) {
  return new Map(members.map(function entry(m) { return [m.user.id, m.user]; }));
});

// Cards grouped by list, each group sorted by position. Pure, so the board
// page can run it on its optimistic copy of the cards too.
export function groupCardsByList(cards, lists) {
  const groups = new Map(lists.map(function empty(list) { return [list.id, []]; }));
  for (const card of cards) {
    const group = groups.get(card.list);
    if (group) group.push(card);
  }
  for (const group of groups.values()) group.sort(compareByPosition);
  return groups;
}
