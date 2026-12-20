import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { describeCardUpdate } from '../../src/lib/activity-text.js';

const before = { title: 'Fix login', done: false, priority: 'medium', dueDate: null, assignees: ['a1'], description: '', labels: [] };
const names = new Map([['a1', 'Ann'], ['b2', 'Ben']]);

describe('describeCardUpdate', function suite() {
  it('describes one change in plain words', function one() {
    assert.equal(describeCardUpdate('Max', before, { done: true }).summary, 'Max marked "Fix login" as done');
    assert.equal(describeCardUpdate('Max', before, { priority: 'urgent' }).summary, 'Max set the priority of "Fix login" to urgent');
    assert.equal(describeCardUpdate('Max', before, { dueDate: new Date('2027-01-03T00:00:00Z') }).summary, 'Max set "Fix login" due 3 Jan 2027');
  });

  it('uses the new title in later parts after a rename', function rename() {
    const result = describeCardUpdate('Max', before, { title: 'Fix sign-in', done: true });
    assert.equal(result.summary, 'Max renamed "Fix login" to "Fix sign-in"; marked "Fix sign-in" as done');
    assert.deepEqual(result.fields, ['title', 'done']);
  });

  it('names who was assigned and unassigned', function people() {
    const result = describeCardUpdate('Max', before, { assignees: ['b2'] }, names);
    assert.equal(result.summary, 'Max assigned Ben to "Fix login"; unassigned Ann from "Fix login"');
  });

  it('returns null when nothing actually changed', function nothing() {
    assert.equal(describeCardUpdate('Max', before, { title: 'Fix login', done: false, assignees: ['a1'], dueDate: null, labels: [] }), null);
  });

  it('notices a removed due date', function removed() {
    const dated = { ...before, dueDate: new Date('2027-01-03T00:00:00Z') };
    assert.equal(describeCardUpdate('Max', dated, { dueDate: null }).summary, 'Max removed the due date of "Fix login"');
  });
});
