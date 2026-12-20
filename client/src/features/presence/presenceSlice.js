// Live connection state and who else is looking at the open board.
import { createSlice } from '@reduxjs/toolkit';
import { boardClosed } from '../boards/boardSlice.js';

// 'offline' (not signed in) | 'connecting' | 'connected' | 'reconnecting'
const initialState = { connection: 'offline', boardId: null, users: [] };

const presenceSlice = createSlice({
  name: 'presence',
  initialState,
  reducers: {
    connectionChanged: function changed(state, action) { state.connection = action.payload; },
    presenceUpdated: function updated(state, action) {
      state.boardId = action.payload.boardId;
      state.users = action.payload.users;
    }
  },
  extraReducers: function build(builder) {
    builder.addCase(boardClosed, function closed(state) { state.boardId = null; state.users = []; });
  }
});

export const { connectionChanged, presenceUpdated } = presenceSlice.actions;
export default presenceSlice.reducer;

export function selectConnection(state) { return state.presence.connection; }
export function selectPresentUsers(state, boardId) {
  return state.presence.boardId === boardId ? state.presence.users : [];
}
