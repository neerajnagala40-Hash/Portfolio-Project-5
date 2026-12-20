// The open board's activity log: fetched in pages, and new rows pushed live.
import { createSlice } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';
import { boardClosed } from '../boards/boardSlice.js';

export const fetchActivity = apiThunk('activity/fetch', async function fetchActivity({ boardId, page = 1 }) {
  const { data } = await http.get(`/boards/${boardId}/activity`, { params: { page, limit: 30 } });
  return { boardId, page, ...data };
});

const initialState = { boardId: null, items: [], page: 0, hasMore: false, status: 'idle' };

const activitySlice = createSlice({
  name: 'activity',
  initialState,
  reducers: {
    // A new row from the socket (Phase 6). Duplicates are ignored: the same
    // row can arrive by socket and in a page fetched at the same moment.
    activityReceived: function received(state, action) {
      const { boardId, activity } = action.payload;
      if (boardId !== state.boardId || state.items.some(function same(a) { return a.id === activity.id; })) return;
      state.items.unshift(activity);
    }
  },
  extraReducers: function build(builder) {
    builder
      .addCase(fetchActivity.pending, function loading(state, action) {
        if (state.boardId !== action.meta.arg.boardId) Object.assign(state, initialState, { boardId: action.meta.arg.boardId });
        state.status = 'loading';
      })
      .addCase(fetchActivity.fulfilled, function loaded(state, action) {
        const { boardId, page, activity, meta } = action.payload;
        if (boardId !== state.boardId) return;
        const known = new Set(state.items.map(function id(a) { return a.id; }));
        state.items = page === 1 ? activity : state.items.concat(activity.filter(function fresh(a) { return !known.has(a.id); }));
        state.page = page;
        state.hasMore = meta.hasNextPage;
        state.status = 'succeeded';
      })
      .addCase(fetchActivity.rejected, function failed(state) { state.status = 'failed'; })
      .addCase(boardClosed, function reset() { return initialState; });
  }
});

export const { activityReceived } = activitySlice.actions;
export default activitySlice.reducer;

export function selectActivity(state) { return state.activity; }
