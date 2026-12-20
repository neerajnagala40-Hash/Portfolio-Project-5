import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compareUrgency, topUrgent, isOverdue } from '../../src/lib/urgency.js';
import { needsReminder, groupRemindersByUser } from '../../src/lib/reminders.js';

const now = Date.parse('2026-06-10T12:00:00Z');
const DAY = 86_400_000;

function card(id, { due = null, priority = 'medium', created = 0, done = false, assignees = ['u1'], sentFor = null } = {}) {
  return {
    id, priority, done, assignees,
    dueDate: due === null ? null : new Date(now + due * DAY).toISOString(),
    reminderSentFor: sentFor,
    createdAt: new Date(now - DAY * 100 + created).toISOString()
  };
}

function ids(list) { return list.map(function id(c) { return c.id; }); }

describe('urgency ranking', function suite() {
  it('puts overdue first, then by due date, then priority, then age', function order() {
    const cards = [
      card('no-date-urgent', { priority: 'urgent' }),
      card('due-in-3', { due: 3 }),
      card('overdue-1-day', { due: -1 }),
      card('due-in-1-low', { due: 1, priority: 'low' }),
      card('overdue-5-days', { due: -5 }),
      card('no-date-low', { priority: 'low' }),
      card('due-in-1-high', { due: 1, priority: 'high' })
    ];
    const sorted = [...cards].sort(function cmp(a, b) { return compareUrgency(a, b, now); });
    assert.deepEqual(ids(sorted), ['overdue-5-days', 'overdue-1-day', 'due-in-1-high', 'due-in-1-low', 'due-in-3', 'no-date-urgent', 'no-date-low']);
  });

  it('keeps exactly the same top k as a full sort', function heapMatchesSort() {
    const priorities = ['low', 'medium', 'high', 'urgent'];
    const cards = Array.from({ length: 300 }, function make(_, i) {
      return card(`c${i}`, { due: i % 7 === 0 ? null : ((i * 37) % 41) - 20, priority: priorities[i % 4], created: i });
    });
    const expected = [...cards].sort(function cmp(a, b) { return compareUrgency(a, b, now); }).slice(0, 10);
    assert.deepEqual(ids(topUrgent(cards, 10, now)), ids(expected));
  });

  it('handles fewer cards than k, and k of 0', function edges() {
    assert.deepEqual(ids(topUrgent([card('a', { due: 2 }), card('b', { due: -1 })], 10, now)), ['b', 'a']);
    assert.deepEqual(topUrgent([card('a')], 0, now), []);
    assert.equal(isOverdue(card('x', { due: -1 }), now), true);
    assert.equal(isOverdue(card('y', { due: -1, done: true }), now), false);
  });
});

describe('overdue reminders', function suite() {
  it('reminds once per due date', function oncePerDueDate() {
    const overdue = card('a', { due: -1 });
    assert.equal(needsReminder(overdue, now), true);
    assert.equal(needsReminder({ ...overdue, reminderSentFor: overdue.dueDate }, now), false);
    // Due date moved after the reminder: a new reminder is due once it passes.
    assert.equal(needsReminder({ ...overdue, reminderSentFor: new Date(now - 3 * DAY).toISOString() }, now), true);
  });

  it('skips done, future, undated and unassigned cards', function skips() {
    assert.equal(needsReminder(card('done', { due: -1, done: true }), now), false);
    assert.equal(needsReminder(card('future', { due: 1 }), now), false);
    assert.equal(needsReminder(card('none'), now), false);
    assert.equal(needsReminder(card('nobody', { due: -1, assignees: [] }), now), false);
  });

  it('groups one digest per assignee', function digest() {
    const grouped = groupRemindersByUser([
      card('a', { due: -1, assignees: ['u1', 'u2'] }),
      card('b', { due: -2, assignees: ['u1'] }),
      card('c', { due: 2, assignees: ['u2'] })
    ], now);
    assert.deepEqual(ids(grouped.get('u1')), ['a', 'b']);
    assert.deepEqual(ids(grouped.get('u2')), ['a']);
  });
});
