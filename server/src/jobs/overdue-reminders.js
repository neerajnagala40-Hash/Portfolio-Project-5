// Overdue reminders, on plain Node timers (no scheduler library: not a course
// tool, and not needed). Runs a few seconds after start-up and then every
// REMINDER_INTERVAL_MINUTES.
//
// Render's free plan sleeps after 15 minutes without traffic, and timers stop
// while it sleeps. That's fine: each run looks for EVERY overdue card not yet
// reminded for its current due date, so the first run after waking catches up
// on everything that was missed. The same idempotence makes a double run
// harmless.
import config from '../config/index.js';
import logger from '../config/logger.js';
import { Card, Board, User } from '../models/index.js';
import { groupRemindersByUser } from '../lib/reminders.js';
import { overdueEmail } from '../lib/email-templates.js';
import { sendEmail } from '../services/email.js';

// Read by /ops.
export const jobStatus = { lastRunAt: null, lastResult: null, running: false, nextRunAt: null };

export async function runOverdueReminders(now = new Date()) {
  if (jobStatus.running) return { skipped: true };
  jobStatus.running = true;
  const result = { cards: 0, emails: 0, skippedDemo: 0, failures: 0 };
  try {
    // Candidates come from the index { done, dueDate }; the "already reminded
    // for this due date" check is in the pure function.
    const cards = await Card.find({ done: false, dueDate: { $lt: now }, 'assignees.0': { $exists: true } })
      .select('title dueDate reminderSentFor done assignees board')
      .lean();
    const plain = cards.map(function toPlain(card) { return { ...card, id: String(card._id), assignees: card.assignees.map(String) }; });
    const byUser = groupRemindersByUser(plain, now.getTime());
    if (byUser.size === 0) return result;

    const users = new Map((await User.find({ _id: { $in: [...byUser.keys()] } }).select('name email').lean()).map(function entry(u) { return [String(u._id), u]; }));
    const boardIds = [...new Set([...byUser.values()].flat().map(function board(c) { return String(c.board); }))];
    const boards = new Map((await Board.find({ _id: { $in: boardIds } }).select('title').lean()).map(function entry(b) { return [String(b._id), b.title]; }));

    // A card is marked as reminded only when every assignee's email went out
    // (or was skipped on purpose), so a failed send is retried next run.
    const failedCards = new Set();
    for (const [userId, userCards] of byUser) {
      const user = users.get(userId);
      if (!user) continue;
      const email = overdueEmail({
        userName: user.name,
        appUrl: config.clientUrl,
        cards: userCards.map(function describe(card) { return { id: card.id, title: card.title, dueDate: card.dueDate, boardId: String(card.board), boardTitle: boards.get(String(card.board)) || 'a board' }; })
      });
      try {
        const sent = await sendEmail({ to: user.email, ...email });
        if (sent && sent.skipped) result.skippedDemo += 1;
        else result.emails += 1;
      } catch (error) {
        result.failures += 1;
        for (const card of userCards) failedCards.add(card.id);
        logger.error('Overdue reminder email failed', { error: error.message, userId });
      }
    }

    const toMark = plain.filter(function due(card) { return [...byUser.values()].some(function has(list) { return list.includes(card); }) && !failedCards.has(card.id); });
    // The dueDate condition: if someone changed the due date meanwhile, the
    // card isn't marked, and the new date gets its own reminder.
    await Promise.all(toMark.map(function mark(card) {
      return Card.updateOne({ _id: card._id, dueDate: card.dueDate }, { $set: { reminderSentFor: card.dueDate } });
    }));
    result.cards = toMark.length;
    return result;
  } catch (error) {
    result.error = error.message;
    logger.error('Overdue reminder run failed', { error: error.message });
    return result;
  } finally {
    jobStatus.running = false;
    jobStatus.lastRunAt = now.toISOString();
    jobStatus.lastResult = result;
    if (result.cards || result.failures) logger.info('Overdue reminders sent', result);
  }
}

let timers = [];

export function startReminderJob({ intervalMinutes = config.reminders.intervalMinutes, firstDelayMs = 5000 } = {}) {
  stopReminderJob();
  const intervalMs = intervalMinutes * 60_000;
  function run() {
    jobStatus.nextRunAt = new Date(Date.now() + intervalMs).toISOString();
    runOverdueReminders();
  }
  // unref(): these timers never keep the process alive on their own (clean
  // shutdown, and tests can exit).
  timers.push(setTimeout(run, firstDelayMs).unref());
  timers.push(setInterval(run, intervalMs).unref());
  jobStatus.nextRunAt = new Date(Date.now() + firstDelayMs).toISOString();
  logger.info(`Overdue reminders: every ${intervalMinutes} min`);
}

export function stopReminderJob() {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
}
