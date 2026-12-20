// Due-date helpers for cards (pure; `now` is passed in so tests control time).
const DAY = 24 * 60 * 60 * 1000;

// 'done' | 'overdue' | 'today' | 'soon' (within 3 days) | 'later' | null
export function dueStatus(card, now = Date.now()) {
  if (!card.dueDate) return null;
  if (card.done) return 'done';
  const due = new Date(card.dueDate).getTime();
  if (due < now) return 'overdue';
  // "Today" means the same calendar day where the user is, not "within 24 h".
  if (new Date(due).toDateString() === new Date(now).toDateString()) return 'today';
  if (due - now < 3 * DAY) return 'soon';
  return 'later';
}

export function formatDue(value, now = Date.now()) {
  const date = new Date(value);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

// ISO string ↔ the value of <input type="datetime-local"> (local time, no zone).
export function toLocalInput(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function fromLocalInput(value) {
  return value ? new Date(value).toISOString() : null;
}

export function timeAgo(value, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - new Date(value).getTime()) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(value).toLocaleDateString();
}
