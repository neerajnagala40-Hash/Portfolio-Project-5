// Which overdue reminders to send (pure). A card is reminded once per due
// date: `reminderSentFor` stores the due date it was sent for, so moving the
// due date later re-arms the reminder, and running the job twice (or after
// the server slept through several runs) never sends the same email twice.
export function needsReminder(card, now) {
  if (card.done || !card.dueDate || !card.assignees || card.assignees.length === 0) return false;
  const due = new Date(card.dueDate).getTime();
  if (due >= now) return false;
  return !card.reminderSentFor || new Date(card.reminderSentFor).getTime() !== due;
}

// cards: [{ id, title, dueDate, reminderSentFor, done, assignees: [userId…] }]
// Returns Map userId → cards, so each person gets one digest email.
export function groupRemindersByUser(cards, now) {
  const byUser = new Map();
  for (const card of cards) {
    if (!needsReminder(card, now)) continue;
    for (const userId of card.assignees) {
      const key = String(userId);
      if (!byUser.has(key)) byUser.set(key, []);
      byUser.get(key).push(card);
    }
  }
  return byUser;
}
