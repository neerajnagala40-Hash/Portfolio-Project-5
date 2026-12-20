// The boards of each workspace (the workspace page's list). The open board's
// lists and cards live in boardSlice.js.
import { createSlice, createEntityAdapter, createSelector } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';
import { deleteWorkspace } from '../workspaces/workspacesSlice.js';

export const fetchBoards = apiThunk('boards/fetchForWorkspace', async function fetchBoards(workspaceId) {
  return { workspaceId, boards: (await http.get(`/workspaces/${workspaceId}/boards`)).data.boards };
});
export const createBoard = apiThunk('boards/create', async function createBoard({ workspaceId, ...fields }) {
  return (await http.post(`/workspaces/${workspaceId}/boards`, fields)).data.board;
});
export const updateBoard = apiThunk('boards/update', async function updateBoard({ boardId, ...fields }) {
  return (await http.patch(`/boards/${boardId}`, fields)).data.board;
});
export const deleteBoard = apiThunk('boards/delete', async function deleteBoard(board) {
  await http.delete(`/boards/${board.id}`);
  return board;
});

const adapter = createEntityAdapter({
  sortComparer: function byCreated(a, b) { return a.createdAt.localeCompare(b.createdAt); }
});

const boardsSlice = createSlice({
  name: 'boards',
  initialState: adapter.getInitialState({ statusByWorkspace: {} }),
  reducers: {
    boardRemoved: function removed(state, action) { adapter.removeOne(state, action.payload); }
  },
  extraReducers: function build(builder) {
    builder
      .addCase(fetchBoards.pending, function loading(state, action) { state.statusByWorkspace[action.meta.arg] = 'loading'; })
      .addCase(fetchBoards.rejected, function failed(state, action) { state.statusByWorkspace[action.meta.arg] = 'failed'; })
      .addCase(fetchBoards.fulfilled, function loaded(state, action) {
        const { workspaceId, boards } = action.payload;
        // Replace this workspace's boards only (another workspace's stay cached).
        const stale = state.ids.filter(function inWorkspace(id) { return state.entities[id].workspace === workspaceId; });
        adapter.removeMany(state, stale);
        adapter.upsertMany(state, boards);
        state.statusByWorkspace[workspaceId] = 'succeeded';
      })
      .addCase(createBoard.fulfilled, function created(state, action) { adapter.addOne(state, { cardCount: 0, openCardCount: 0, ...action.payload }); })
      .addCase(updateBoard.fulfilled, function updated(state, action) { adapter.upsertOne(state, action.payload); })
      .addCase(deleteBoard.fulfilled, function deleted(state, action) { adapter.removeOne(state, action.payload.id); })
      .addCase(deleteWorkspace.fulfilled, function workspaceGone(state, action) {
        adapter.removeMany(state, state.ids.filter(function inWorkspace(id) { return state.entities[id].workspace === action.payload; }));
      });
  }
});

export const { boardRemoved } = boardsSlice.actions;
export default boardsSlice.reducer;

const selectors = adapter.getSelectors(function root(state) { return state.boards; });
export const selectBoardSummary = selectors.selectById;

// A memoised selector per component instance (each remembers its own
// workspace id), so the filtered array is only rebuilt when boards change.
export function makeSelectBoardsForWorkspace() {
  return createSelector(
    [selectors.selectAll, function workspaceIdArg(state, workspaceId) { return workspaceId; }],
    function inWorkspace(all, workspaceId) {
      return all.filter(function belongs(board) { return board.workspace === workspaceId; });
    }
  );
}

export function selectBoardsStatus(state, workspaceId) {
  return state.boards.statusByWorkspace[workspaceId] || 'idle';
}
