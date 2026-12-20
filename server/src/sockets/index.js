// Socket.io: live updates. REST stays the only way to change data; sockets
// only tell other people what changed (see services/board-events.js).
//
// Rooms:
//   user:<userId>   every socket of a user (workspace-level news, kicks)
//   board:<boardId> everyone looking at a board (changes, activity, presence)
//
// Security: the handshake needs a valid access token (same JWT as the REST
// API), and joining a board room re-checks workspace membership in the
// database, so a guessed board id gets nothing.
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import config from '../config/index.js';
import logger from '../config/logger.js';
import appEvents, { EVENTS } from '../services/events.js';
import { ACTIVITY_CREATED } from '../services/activity.js';
import { verifyAccessToken } from '../services/tokens.js';
import { Presence } from './presence.js';

const ID = /^[a-f\d]{24}$/i;

let io = null;
export const presence = new Presence();

function boardRoom(boardId) { return `board:${boardId}`; }
function userRoom(userId) { return `user:${userId}`; }

function authenticateSocket(socket, next) {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (typeof token !== 'string' || !token) return next(new Error('AUTH_REQUIRED'));
  try {
    const payload = verifyAccessToken(token);
    socket.data.user = { id: payload.sub, name: payload.name };
    // boardId → workspaceId of the rooms this socket is in (for kicks).
    socket.data.boards = new Map();
    return next();
  } catch (error) {
    // The client refreshes its token and reconnects on this message.
    return next(new Error(error.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'AUTH_INVALID'));
  }
}

function broadcastPresence(boardId) {
  if (io) io.to(boardRoom(boardId)).emit('presence', { boardId, users: presence.list(boardId) });
}

function leaveBoard(socket, boardId) {
  if (!socket.data.boards.has(boardId)) return;
  socket.data.boards.delete(boardId);
  socket.leave(boardRoom(boardId));
  if (presence.leave(boardId, socket.data.user.id, socket.id)) broadcastPresence(boardId);
}

// Is the user a member of the board's workspace? (Viewers may watch.)
async function findAccessibleBoard(boardId, userId) {
  const Board = mongoose.model('Board');
  const Workspace = mongoose.model('Workspace');
  const board = await Board.findById(boardId).select('workspace').lean();
  if (!board) return null;
  const member = await Workspace.exists({ _id: board.workspace, 'members.user': userId });
  return member ? { workspaceId: String(board.workspace) } : null;
}

function handleConnection(socket) {
  const { user } = socket.data;
  socket.join(userRoom(user.id));

  // Acknowledgement callbacks answer every request, so the client knows
  // whether it is in the room instead of guessing.
  socket.on('board:join', async function joinBoard(data, ack) {
    const reply = typeof ack === 'function' ? ack : function noop() {};
    const boardId = data && data.boardId;
    if (typeof boardId !== 'string' || !ID.test(boardId)) return reply({ ok: false, error: 'NOT_FOUND' });
    try {
      const found = await findAccessibleBoard(boardId, user.id);
      if (!found || !socket.connected) return reply({ ok: false, error: 'NOT_FOUND' });
      socket.data.boards.set(boardId, found.workspaceId);
      socket.join(boardRoom(boardId));
      if (presence.join(boardId, user, socket.id)) broadcastPresence(boardId);
      return reply({ ok: true, users: presence.list(boardId) });
    } catch (error) {
      logger.error('board:join failed', { error: error.message, boardId, userId: user.id });
      return reply({ ok: false, error: 'SERVER_ERROR' });
    }
  });

  socket.on('board:leave', function leave(data) {
    if (data && typeof data.boardId === 'string') leaveBoard(socket, data.boardId);
  });

  socket.on('disconnect', function disconnected() {
    for (const boardId of [...socket.data.boards.keys()]) leaveBoard(socket, boardId);
  });
}

// Every socket of these users currently in a board of this workspace.
async function socketsInWorkspace(workspaceId, userIds) {
  const result = [];
  for (const userId of userIds) {
    const sockets = await io.in(userRoom(userId)).fetchSockets();
    for (const remote of sockets) {
      // fetchSockets() returns the local Socket objects on a single server.
      const socket = io.sockets.sockets.get(remote.id);
      if (!socket) continue;
      for (const [boardId, wsId] of socket.data.boards) {
        if (wsId === workspaceId) result.push({ socket, boardId });
      }
    }
  }
  return result;
}

async function memberIds(workspaceId) {
  const workspace = await mongoose.model('Workspace').findById(workspaceId).select('members.user').lean();
  return workspace ? workspace.members.map(function id(m) { return String(m.user); }) : [];
}

// Listeners on the app's event bus. Registered once per process; they use
// whichever io is current (tests create and close several servers).
let listening = false;
function registerSocketListeners() {
  if (listening) return;
  listening = true;

  appEvents.on(EVENTS.BOARD_CHANGE, function relayChange(change) {
    if (!io) return;
    const message = { boardId: change.boardId, type: change.type, payload: change.payload, actor: change.actor, at: change.at };
    const room = boardRoom(change.boardId);
    if (change.type === 'board.deleted') {
      // Everyone hears it (the deleter's other tabs too), then the room closes.
      io.to(room).emit('board:event', message);
      io.in(room).socketsLeave(room);
      return;
    }
    // except(originSocketId): the tab that made the change already has the
    // server's answer from its HTTP response. (A forged id could at worst
    // hide one update from one socket in this room; nobody outside the room
    // ever receives anything.)
    const target = change.originSocketId ? io.to(room).except(change.originSocketId) : io.to(room);
    target.emit('board:event', message);
  });

  appEvents.on(ACTIVITY_CREATED, function relayActivity({ boardId, activity }) {
    // Sent to the author too: the activity row isn't in their HTTP response.
    if (io) io.to(boardRoom(boardId)).emit('activity:created', { boardId, activity });
  });

  appEvents.onAsync(EVENTS.MEMBERS_CHANGED, 'sockets: members changed', async function membersChanged({ workspaceId, userId, role }) {
    if (!io) return;
    const ids = await memberIds(workspaceId);
    for (const id of ids) io.to(userRoom(id)).emit('workspace:changed', { workspaceId, reason: 'members' });
    if (role === null && userId) {
      // Removed (or left): out of every board room of that workspace, now,
      // not at their next reconnect.
      for (const { socket, boardId } of await socketsInWorkspace(workspaceId, [userId])) leaveBoard(socket, boardId);
      io.to(userRoom(userId)).emit('workspace:removed', { workspaceId });
    }
  });

  appEvents.onAsync(EVENTS.WORKSPACE_CHANGED, 'sockets: workspace changed', async function workspaceChanged({ workspaceId }) {
    if (!io) return;
    for (const id of await memberIds(workspaceId)) io.to(userRoom(id)).emit('workspace:changed', { workspaceId, reason: 'details' });
  });

  appEvents.onAsync(EVENTS.WORKSPACE_DELETED, 'sockets: workspace deleted', async function workspaceDeleted({ workspaceId, memberIds: ids = [] }) {
    if (!io) return;
    for (const { socket, boardId } of await socketsInWorkspace(workspaceId, ids)) leaveBoard(socket, boardId);
    for (const id of ids) io.to(userRoom(id)).emit('workspace:removed', { workspaceId, deleted: true });
  });
}

export function attachSockets(httpServer) {
  io = new Server(httpServer, {
    // Same allow-list as the REST API. No cookies are used: the token goes
    // in the handshake's auth payload.
    cors: { origin: config.corsOrigins },
    // Messages are small JSON; anything large is a mistake or an attack.
    maxHttpBufferSize: 100_000
  });
  io.use(authenticateSocket);
  io.on('connection', handleConnection);
  registerSocketListeners();
  return io;
}

export async function detachSockets() {
  if (!io) return;
  const closing = io;
  io = null;
  presence.boards.clear();
  await closing.close();
}

export function socketStats() {
  return { connections: io ? io.engine.clientsCount : 0, boardsWatched: presence.boardCount() };
}
