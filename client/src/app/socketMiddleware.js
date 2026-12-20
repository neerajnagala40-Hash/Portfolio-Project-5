// Redux middleware that owns the Socket.io connection. Components never
// touch the socket: they dispatch ordinary actions (loadBoard, boardClosed,
// logout…) and this middleware reacts, and server messages come back as
// ordinary actions (boardEventReceived…). Being Redux middleware is what the
// course taught for side effects that live outside components.
import { io } from 'socket.io-client';
import { refreshSession, setSocketIdSource } from '../api/http.js';
import { login, register, restoreSession, logout, logoutEverywhere, sessionExpired, sessionRefreshed } from '../features/auth/authSlice.js';
import { loadBoard, boardClosed, boardEventReceived, boardAccessLost } from '../features/boards/boardSlice.js';
import { activityReceived } from '../features/activity/activitySlice.js';
import { connectionChanged, presenceUpdated } from '../features/presence/presenceSlice.js';
import { fetchWorkspaces, fetchWorkspace, workspaceRemoved } from '../features/workspaces/workspacesSlice.js';

export function createDefaultSocket(getToken) {
  // Empty VITE_SOCKET_URL = this site's origin (the Vite proxy in development).
  const url = import.meta.env.VITE_SOCKET_URL || undefined;
  return io(url, {
    autoConnect: false,
    // A function, so every (re)connection sends the current token, not the
    // one from when the socket was created.
    auth: function sendToken(callback) { callback({ token: getToken() }); },
    transports: ['websocket', 'polling']
  });
}

const SIGNED_IN = [login.fulfilled.type, register.fulfilled.type, restoreSession.fulfilled.type];
const SIGNED_OUT = [logout.fulfilled.type, logoutEverywhere.fulfilled.type, sessionExpired.type, restoreSession.rejected.type];

// createSocket is injected so tests can pass a fake socket.
export function createSocketMiddleware(createSocket = createDefaultSocket) {
  return function socketMiddleware(store) {
    let socket = null;
    let currentBoard = null;
    let hasConnectedBefore = false;

    function token() { return store.getState().auth.accessToken; }

    function joinCurrentBoard() {
      if (!socket || !socket.connected || !currentBoard) return;
      const boardId = currentBoard;
      socket.emit('board:join', { boardId }, function joined(reply) {
        if (reply && reply.ok && boardId === currentBoard) store.dispatch(presenceUpdated({ boardId, users: reply.users }));
      });
    }

    function setUp() {
      socket = createSocket(token);
      setSocketIdSource(function socketId() { return socket && socket.connected ? socket.id : null; });

      socket.on('connect', function connected() {
        store.dispatch(connectionChanged('connected'));
        joinCurrentBoard();
        // Events sent while we were offline are lost: reload the open board
        // so nothing is missed (versions keep the merge safe).
        if (hasConnectedBefore && currentBoard) store.dispatch(loadBoard(currentBoard));
        hasConnectedBefore = true;
      });

      socket.on('disconnect', function disconnected(reason) {
        // 'io client disconnect' = we closed it on purpose (logout).
        store.dispatch(connectionChanged(reason === 'io client disconnect' ? 'offline' : 'reconnecting'));
      });

      socket.on('connect_error', async function failed(error) {
        if (error.message === 'TOKEN_EXPIRED') {
          // Refresh like the HTTP layer does, then try again with the new token.
          try {
            store.dispatch(sessionRefreshed(await refreshSession()));
            socket.connect();
          } catch {
            store.dispatch(sessionExpired());
          }
          return;
        }
        // Server unreachable: Socket.io keeps retrying by itself.
        store.dispatch(connectionChanged('reconnecting'));
      });

      socket.on('board:event', function boardEvent(message) { store.dispatch(boardEventReceived(message)); });
      socket.on('activity:created', function activity(message) { store.dispatch(activityReceived(message)); });
      socket.on('presence', function presence(message) {
        if (message.boardId === currentBoard) store.dispatch(presenceUpdated(message));
      });

      socket.on('workspace:changed', function workspaceChanged({ workspaceId }) {
        const state = store.getState();
        // Roles or members changed: refresh what's on screen, so buttons
        // match the new permissions (the server enforces them either way).
        if (state.workspaces.entities[workspaceId]) store.dispatch(fetchWorkspace(workspaceId));
        if (currentBoard && state.board.workspace && state.board.workspace.id === workspaceId) store.dispatch(loadBoard(currentBoard));
      });

      socket.on('workspace:removed', function workspaceGone({ workspaceId, deleted }) {
        const state = store.getState();
        store.dispatch(workspaceRemoved(workspaceId));
        if (currentBoard && state.board.workspace && state.board.workspace.id === workspaceId) {
          store.dispatch(boardAccessLost(deleted ? 'deleted' : 'removed'));
        }
        store.dispatch(fetchWorkspaces());
      });
    }

    return function wrapDispatch(next) {
      return function handle(action) {
        const result = next(action);

        if (SIGNED_IN.includes(action.type)) {
          if (!socket) setUp();
          if (!socket.connected) {
            store.dispatch(connectionChanged('connecting'));
            socket.connect();
          }
        } else if (SIGNED_OUT.includes(action.type)) {
          currentBoard = null;
          hasConnectedBefore = false;
          if (socket) socket.disconnect();
          store.dispatch(connectionChanged('offline'));
        } else if (action.type === loadBoard.pending.type) {
          if (action.meta.arg !== currentBoard) {
            if (currentBoard && socket && socket.connected) socket.emit('board:leave', { boardId: currentBoard });
            currentBoard = action.meta.arg;
            joinCurrentBoard();
          }
        } else if (action.type === boardClosed.type) {
          if (currentBoard && socket && socket.connected) socket.emit('board:leave', { boardId: currentBoard });
          currentBoard = null;
        }
        return result;
      };
    };
  };
}

export const socketMiddleware = createSocketMiddleware();
