import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, ROLES, can, permissionsFor, buildRoleMap, countOwners, checkRoleChange } from '../../src/lib/permissions.js';

describe('permission table', function suite() {
  it('gives owners every action', function owners() {
    for (const action of ACTIONS) assert.ok(can('owner', action), action);
  });

  it('lets viewers only look', function viewers() {
    assert.deepEqual(permissionsFor('viewer'), ['workspace.view', 'board.view']);
  });

  it('lets members edit but not manage', function members() {
    assert.ok(can('member', 'card.write'));
    assert.ok(can('member', 'comment.create'));
    for (const action of ['members.manage', 'invites.manage', 'board.delete', 'workspace.delete', 'comment.moderate']) {
      assert.equal(can('member', action), false, action);
    }
  });

  it('refuses unknown roles and actions', function unknown() {
    assert.equal(can('admin', 'card.write'), false);
    assert.equal(can('owner', 'teleport'), false);
    assert.equal(can(undefined, 'board.view'), false);
  });

  it('has a strict hierarchy: each role can do everything the next one can', function hierarchy() {
    for (let i = 1; i < ROLES.length; i += 1) {
      for (const action of permissionsFor(ROLES[i])) assert.ok(can(ROLES[i - 1], action));
    }
  });
});

describe('role map', function suite() {
  const members = [{ user: 'a', role: 'owner' }, { user: { _id: 'b' }, role: 'member' }, { user: 'c', role: 'viewer' }];

  it('maps user ids (plain or populated) to roles', function map() {
    const roles = buildRoleMap(members);
    assert.equal(roles.get('a'), 'owner');
    assert.equal(roles.get('b'), 'member');
    assert.equal(roles.has('z'), false);
  });

  it('protects the last owner', function lastOwner() {
    const roles = buildRoleMap(members);
    assert.equal(countOwners(roles), 1);
    assert.equal(checkRoleChange(roles, 'a', 'member'), 'LAST_OWNER');
    assert.equal(checkRoleChange(roles, 'a', null), 'LAST_OWNER');
    assert.equal(checkRoleChange(roles, 'b', 'viewer'), null);
    assert.equal(checkRoleChange(roles, 'z', 'viewer'), 'NOT_A_MEMBER');
    roles.set('b', 'owner');
    assert.equal(checkRoleChange(roles, 'a', 'member'), null);
  });
});
