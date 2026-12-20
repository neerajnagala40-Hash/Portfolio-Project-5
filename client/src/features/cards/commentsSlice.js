// Comments per card (only for cards whose dialog has been opened).
import { createSlice } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';
import { boardClosed, boardEventReceived } from '../boards/boardSlice.js';

export const fetchComments = apiThunk('comments/fetch', async function fetchComments({ cardId, page = 1 }) {
  const { data } = await http.get(`/cards/${cardId}/comments`, { params: { page, limit: 20 } });
  return { cardId, page, ...data };
});
export const postComment = apiThunk('comments/post', async function postComment({ cardId, text }) {
  return { cardId, ...(await http.post(`/cards/${cardId}/comments`, { text })).data };
});
export const editComment = apiThunk('comments/edit', async function editComment({ commentId, text }) {
  return (await http.patch(`/comments/${commentId}`, { text })).data;
});
export const removeComment = apiThunk('comments/remove', async function removeComment({ cardId, commentId }) {
  await http.delete(`/comments/${commentId}`);
  return { cardId, commentId };
});

function addComment(state, cardId, comment) {
  const entry = state.byCard[cardId];
  // Only cards whose comments are loaded keep a copy; others fetch when opened.
  if (!entry) return;
  if (entry.items.some(function same(c) { return c.id === comment.id; })) return;
  entry.items.unshift(comment);
  entry.total += 1;
}

function replaceComment(state, cardId, comment) {
  const entry = state.byCard[cardId];
  if (!entry) return;
  entry.items = entry.items.map(function swap(c) { return c.id === comment.id ? comment : c; });
}

function dropComment(state, cardId, commentId) {
  const entry = state.byCard[cardId];
  if (!entry) return;
  const before = entry.items.length;
  entry.items = entry.items.filter(function keep(c) { return c.id !== commentId; });
  if (entry.items.length < before) entry.total -= 1;
}

const commentsSlice = createSlice({
  name: 'comments',
  initialState: { byCard: {} },
  reducers: {},
  extraReducers: function build(builder) {
    builder
      .addCase(fetchComments.pending, function loading(state, action) {
        const { cardId } = action.meta.arg;
        if (!state.byCard[cardId]) state.byCard[cardId] = { items: [], total: 0, page: 0, hasMore: false, status: 'loading' };
        else state.byCard[cardId].status = 'loading';
      })
      .addCase(fetchComments.fulfilled, function loaded(state, action) {
        const { cardId, page, comments, meta } = action.payload;
        const entry = state.byCard[cardId];
        const known = new Set(page === 1 ? [] : entry.items.map(function id(c) { return c.id; }));
        entry.items = page === 1 ? comments : entry.items.concat(comments.filter(function fresh(c) { return !known.has(c.id); }));
        entry.total = meta.total;
        entry.page = page;
        entry.hasMore = meta.hasNextPage;
        entry.status = 'succeeded';
      })
      .addCase(fetchComments.rejected, function failed(state, action) {
        state.byCard[action.meta.arg.cardId].status = 'failed';
      })
      .addCase(postComment.fulfilled, function posted(state, action) { addComment(state, action.payload.cardId, action.payload.comment); })
      .addCase(editComment.fulfilled, function edited(state, action) { replaceComment(state, action.payload.comment.card, action.payload.comment); })
      .addCase(removeComment.fulfilled, function removed(state, action) { dropComment(state, action.payload.cardId, action.payload.commentId); })
      // Live comments from other people (Phase 6 socket events).
      .addCase(boardEventReceived, function live(state, action) {
        const { type, payload } = action.payload;
        if (type === 'comment.created') addComment(state, payload.cardId, payload.comment);
        if (type === 'comment.updated') replaceComment(state, payload.cardId, payload.comment);
        if (type === 'comment.deleted') dropComment(state, payload.cardId, payload.commentId);
      })
      .addCase(boardClosed, function reset() { return { byCard: {} }; });
  }
});

export default commentsSlice.reducer;

const EMPTY = { items: [], total: 0, page: 0, hasMore: false, status: 'idle' };
export function selectCommentsForCard(state, cardId) {
  return state.comments.byCard[cardId] || EMPTY;
}
