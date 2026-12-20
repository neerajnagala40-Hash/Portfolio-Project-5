// "My urgent tasks": rank open cards by urgency and keep the top k.
// Pure (plain objects in, plain objects out), so it's tested without a database.
import MinHeap from './min-heap.js';
import { PRIORITY_RANK } from './card-fields.js';

// Negative when a is MORE urgent than b. Order:
//   1. overdue before not overdue
//   2. has a due date before no due date
//   3. earlier due date first
//   4. higher priority first (urgent, high, medium, low)
//   5. oldest card first (stable tie-break)
export function compareUrgency(a, b, now) {
  const aDue = a.dueDate ? new Date(a.dueDate).getTime() : null;
  const bDue = b.dueDate ? new Date(b.dueDate).getTime() : null;
  const aOverdue = aDue !== null && aDue < now;
  const bOverdue = bDue !== null && bDue < now;
  if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
  if ((aDue === null) !== (bDue === null)) return aDue === null ? 1 : -1;
  if (aDue !== null && aDue !== bDue) return aDue - bDue;
  const priority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (priority !== 0) return priority;
  return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
}

// The k most urgent cards, most urgent first, in O(n log k): the heap holds
// the current top k with the LEAST urgent at its root, so each new card is
// compared with that one card and, if more urgent, replaces it.
export function topUrgent(cards, k, now = Date.now()) {
  if (k <= 0) return [];
  const heap = new MinHeap(function leastUrgentFirst(a, b) { return compareUrgency(b, a, now); });
  for (const card of cards) {
    if (heap.size < k) heap.push(card);
    else if (compareUrgency(card, heap.peek(), now) < 0) heap.replaceTop(card);
  }
  const result = [];
  while (heap.size > 0) result.push(heap.pop());
  return result.reverse();
}

export function isOverdue(card, now = Date.now()) {
  return Boolean(card.dueDate) && !card.done && new Date(card.dueDate).getTime() < now;
}
