// Who may do what in a workspace (pure: no Express, no database).
// The server is the gate; the React client reads the same table only to
// hide buttons a role can't use.
//
// Why a table instead of if/else in each controller: every rule is in one
// place, a test can check every role against every action, and adding an
// action is one line here.

export const ROLES = Object.freeze(['owner', 'member', 'viewer']);

const VIEW = ['workspace.view', 'board.view'];
const EDIT = [
  'board.create', 'board.update',
  'list.write',
  'card.write',
  'comment.create',
  'attachment.write'
];
const OWN = [
  'workspace.update', 'workspace.delete',
  'members.manage', 'invites.manage',
  'board.delete',
  // Owners can remove anyone's comment (moderation); members only their own.
  'comment.moderate'
];

// A Set per role: has() is O(1), and the sets are built once at start-up.
const PERMISSIONS = Object.freeze({
  owner: new Set([...VIEW, ...EDIT, ...OWN]),
  member: new Set([...VIEW, ...EDIT]),
  viewer: new Set(VIEW)
});

export const ACTIONS = Object.freeze([...new Set([...VIEW, ...EDIT, ...OWN])]);

export function isRole(value) {
  return ROLES.includes(value);
}

export function can(role, action) {
  const allowed = PERMISSIONS[role];
  return Boolean(allowed && allowed.has(action));
}

// Every action a role may take, for the client (sent with the workspace).
export function permissionsFor(role) {
  return ACTIONS.filter(function allowed(action) { return can(role, action); });
}

// Hashing for O(1) lookups: members array → Map(userId → role).
// Built once per request, then used for the caller's role and for checks like
// "is every assignee a member?" without scanning the array again each time.
export function buildRoleMap(members) {
  const roles = new Map();
  for (const member of members) {
    roles.set(String(member.user && member.user._id ? member.user._id : member.user), member.role);
  }
  return roles;
}

export function countOwners(roles) {
  let owners = 0;
  for (const role of roles.values()) if (role === 'owner') owners += 1;
  return owners;
}

// The last owner can't leave or be demoted: a workspace with no owner could
// never invite anyone or be deleted again. Returns a reason, or null if fine.
export function checkRoleChange(roles, userId, newRole) {
  const current = roles.get(String(userId));
  if (!current) return 'NOT_A_MEMBER';
  if (current === 'owner' && newRole !== 'owner' && countOwners(roles) === 1) return 'LAST_OWNER';
  return null;
}
