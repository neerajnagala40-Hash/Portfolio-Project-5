// The app's event bus (Node's core EventEmitter). Controllers announce what
// happened after the database write succeeded ("card.updated"); listeners
// react: the activity log records it, Socket.io broadcasts it, email goes out.
// Controllers don't know about sockets or the activity log, and a new
// reaction is one more listener, not a change to every controller.
import { EventEmitter } from 'node:events';
import logger from '../config/logger.js';

export const EVENTS = Object.freeze({
  WORKSPACE_CHANGED: 'workspace.changed',
  WORKSPACE_DELETED: 'workspace.deleted',
  MEMBERS_CHANGED: 'workspace.membersChanged',
  // One event for every change inside a board (see services/board-events.js).
  BOARD_CHANGE: 'board.change'
});

class AppEvents extends EventEmitter {
  // A rejected promise inside an EventEmitter listener would be an unhandled
  // rejection, so every async listener is wrapped: its failure is logged and
  // nothing else breaks (the user's request already succeeded).
  onAsync(event, name, listener) {
    this.on(event, function runListener(payload) {
      Promise.resolve()
        .then(function call() { return listener(payload); })
        .catch(function logFailure(error) {
          logger.error(`Listener "${name}" failed for ${event}`, { error: error.message, stack: error.stack });
        });
    });
  }
}

const appEvents = new AppEvents();
// Several listeners per event is normal here (activity, sockets, tests).
appEvents.setMaxListeners(50);
export default appEvents;
