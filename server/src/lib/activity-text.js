// Turns a card change into one readable line for the activity log (pure).
// Written when the change happens, so the log still makes sense after the
// card is renamed or deleted.
function shortDate(value) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function sameIds(a, b) {
  const left = a.map(String).sort();
  const right = b.map(String).sort();
  return left.length === right.length && left.every(function equal(id, i) { return id === right[i]; });
}

function namesOf(ids, names) {
  return ids.map(function name(id) { return names.get(String(id)) || 'someone'; }).join(', ');
}

// before: the card before the update; changes: the validated fields;
// names: Map(userId → name). Returns { summary, fields } or null if nothing changed.
export function describeCardUpdate(actorName, before, changes, names = new Map()) {
  const title = `"${changes.title !== undefined ? changes.title : before.title}"`;
  const parts = [];
  const fields = [];

  if (changes.title !== undefined && changes.title !== before.title) {
    parts.push(`renamed "${before.title}" to ${title}`);
    fields.push('title');
  }
  if (changes.done !== undefined && changes.done !== before.done) {
    parts.push(changes.done ? `marked ${title} as done` : `reopened ${title}`);
    fields.push('done');
  }
  if (changes.priority !== undefined && changes.priority !== before.priority) {
    parts.push(`set the priority of ${title} to ${changes.priority}`);
    fields.push('priority');
  }
  if (changes.dueDate !== undefined) {
    const was = before.dueDate ? new Date(before.dueDate).getTime() : null;
    const now = changes.dueDate ? new Date(changes.dueDate).getTime() : null;
    if (was !== now) {
      parts.push(now === null ? `removed the due date of ${title}` : `set ${title} due ${shortDate(changes.dueDate)}`);
      fields.push('dueDate');
    }
  }
  if (changes.assignees !== undefined && !sameIds(before.assignees, changes.assignees)) {
    const beforeSet = new Set(before.assignees.map(String));
    const afterSet = new Set(changes.assignees.map(String));
    const added = [...afterSet].filter(function isNew(id) { return !beforeSet.has(id); });
    const removed = [...beforeSet].filter(function isGone(id) { return !afterSet.has(id); });
    if (added.length) parts.push(`assigned ${namesOf(added, names)} to ${title}`);
    if (removed.length) parts.push(`unassigned ${namesOf(removed, names)} from ${title}`);
    fields.push('assignees');
  }
  if (changes.description !== undefined && changes.description !== before.description) {
    parts.push(`edited the description of ${title}`);
    fields.push('description');
  }
  if (changes.labels !== undefined && JSON.stringify(changes.labels) !== JSON.stringify(before.labels.map(function plain(l) { return { name: l.name, color: l.color }; }))) {
    parts.push(`changed the labels of ${title}`);
    fields.push('labels');
  }

  if (parts.length === 0) return null;
  return { summary: `${actorName} ${parts.join('; ')}`, fields };
}
