// The activity log listener: every board change that carries an `activity`
// line becomes an Activity row, then is announced again (ACTIVITY_CREATED)
// so the board's socket room can show it live.
import { Activity } from '../models/activity.js';
import appEvents, { EVENTS } from './events.js';

export const ACTIVITY_CREATED = 'activity.created';

export async function recordActivity(change) {
  if (!change.activity) return null;
  const row = await Activity.create({
    board: change.boardId,
    workspace: change.workspaceId,
    actor: change.actor.id,
    actorName: change.actor.name,
    type: change.type,
    card: change.activity.cardId || null,
    list: change.activity.listId || null,
    summary: change.activity.summary.slice(0, 500),
    data: change.activity.data || {}
  });
  appEvents.emit(ACTIVITY_CREATED, { boardId: change.boardId, activity: row.toJSON() });
  return row;
}

let registered = false;

export function registerActivityListener() {
  if (registered) return;
  registered = true;
  appEvents.onAsync(EVENTS.BOARD_CHANGE, 'activity log', recordActivity);
}
