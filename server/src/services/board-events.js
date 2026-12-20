// One helper for every change inside a board. Controllers call announce()
// after the database write succeeded; listeners turn it into an activity row
// (services/activity.js) and a Socket.io broadcast to the board's room
// (sockets/). "Write, then announce" keeps the database the source of truth:
// nobody is ever told about a change that didn't happen.
import appEvents, { EVENTS } from './events.js';

// type: 'card.created', 'card.moved', 'list.deleted'…
// payload: what clients need to update their state (the full object, so a
//   client never has to merge partial changes).
// activity: { summary, cardId?, listId?, data? } or null for changes not worth
//   a log line (e.g. checklist ticks are logged; a rebalance isn't).
export function announce(req, type, { boardId, payload, activity = null }) {
  appEvents.emit(EVENTS.BOARD_CHANGE, {
    type,
    boardId: String(boardId),
    workspaceId: String(req.access.workspace._id),
    actor: { id: req.user.id, name: req.user.name },
    // The socket id of the sender (sent by the client as a header), so the
    // broadcast can skip the tab that made the change: it already has the
    // server's answer from the HTTP response.
    originSocketId: req.get('x-socket-id') || null,
    payload,
    activity,
    at: new Date().toISOString()
  });
}
