// Pure: which fields of the details form differ from the card. Only those
// are sent, so saving without changes sends nothing and logs nothing.
import { fromLocalInput } from '../../lib/dates.js';

function sameLabels(a, b) {
  return a.length === b.length && a.every(function equal(label, i) { return label.name === b[i].name && label.color === b[i].color; });
}

function sameSet(a, b) {
  return a.length === b.length && a.every(function has(id) { return b.includes(id); });
}

export function cardChanges(card, values) {
  const changes = {};
  const title = values.title.trim();
  if (title !== card.title) changes.title = title;
  if (values.description !== (card.description || '')) changes.description = values.description;
  if (values.priority !== card.priority) changes.priority = values.priority;
  const due = fromLocalInput(values.dueDate);
  const currentDue = card.dueDate ? new Date(card.dueDate).toISOString() : null;
  if (due !== currentDue) changes.dueDate = due;
  if (!sameSet(values.assignees, card.assignees)) changes.assignees = values.assignees;
  if (!sameLabels(values.labels, card.labels)) changes.labels = values.labels;
  return changes;
}
