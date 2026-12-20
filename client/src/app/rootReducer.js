// All slices together. Logging out (or the session expiring) resets every
// slice to its initial state, so the next person on this browser never sees
// the previous user's boards for a moment.
import { combineReducers } from '@reduxjs/toolkit';
import authReducer, { logout, logoutEverywhere, sessionExpired } from '../features/auth/authSlice.js';
import workspacesReducer from '../features/workspaces/workspacesSlice.js';
import boardsReducer from '../features/boards/boardsSlice.js';
import boardReducer from '../features/boards/boardSlice.js';
import commentsReducer from '../features/cards/commentsSlice.js';
import activityReducer from '../features/activity/activitySlice.js';
import presenceReducer from '../features/presence/presenceSlice.js';
import urgentReducer from '../features/urgent/urgentSlice.js';

const reducers = {
  auth: authReducer,
  workspaces: workspacesReducer,
  boards: boardsReducer,
  board: boardReducer,
  comments: commentsReducer,
  activity: activityReducer,
  presence: presenceReducer,
  urgent: urgentReducer
};

const RESET_ON = new Set([logout.fulfilled.type, logoutEverywhere.fulfilled.type, sessionExpired.type]);

export function createRootReducer() {
  const appReducer = combineReducers(reducers);
  return function rootReducer(state, action) {
    if (RESET_ON.has(action.type)) {
      // Keep only what the auth reducer decides (e.g. "your session expired").
      const auth = authReducer(state && state.auth, action);
      return { ...appReducer(undefined, action), auth };
    }
    return appReducer(state, action);
  };
}
