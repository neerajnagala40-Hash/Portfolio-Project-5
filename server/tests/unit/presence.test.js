import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Presence } from '../../src/sockets/presence.js';

describe('presence', function suite() {
  const ann = { id: 'u1', name: 'Ann' };
  const bob = { id: 'u2', name: 'Bob' };

  it('counts a person once across tabs, until their last tab leaves', function tabs() {
    const presence = new Presence();
    assert.equal(presence.join('b1', ann, 's1'), true);
    assert.equal(presence.join('b1', ann, 's2'), false);
    assert.equal(presence.join('b1', bob, 's3'), true);
    assert.deepEqual(presence.list('b1').map(function n(u) { return u.name; }), ['Ann', 'Bob']);
    assert.equal(presence.leave('b1', 'u1', 's1'), false);
    assert.equal(presence.list('b1').length, 2);
    assert.equal(presence.leave('b1', 'u1', 's2'), true);
    assert.deepEqual(presence.list('b1'), [{ id: 'u2', name: 'Bob' }]);
    assert.equal(presence.connectionCount(), 1);
  });

  it('forgets empty boards and ignores unknown leaves', function cleanup() {
    const presence = new Presence();
    presence.join('b1', ann, 's1');
    assert.equal(presence.leave('b1', 'u1', 's1'), true);
    assert.equal(presence.boardCount(), 0);
    assert.equal(presence.leave('b1', 'u1', 's1'), false);
    assert.deepEqual(presence.list('nope'), []);
  });
});
