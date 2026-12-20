// Permission middleware: access(resource, action).
//  1. loads the resource named in the URL (workspace, board, list, card…)
//  2. loads its workspace and builds the role Map (userId → role)
//  3. looks up the caller's role: not a member → 404, the workspace's
//     existence is not revealed; a member without the right → 403
// Controllers then find everything on req.access and never re-check roles.
import { Workspace } from '../models/workspace.js';
import { buildRoleMap, can } from '../lib/permissions.js';
import { ForbiddenError, NotFoundError } from '../errors/app-error.js';

// resource name → function(req) resolving to { workspaceId, doc } or null.
// Board, list, card and comment loaders register themselves (see
// registerLoader) so this file doesn't import every model.
const loaders = new Map([
  ['workspace', async function loadWorkspaceParam(req) {
    return { workspaceId: req.params.workspaceId, doc: null };
  }]
]);

export function registerLoader(resource, loader) {
  loaders.set(resource, loader);
}

const FORBIDDEN_MESSAGES = {
  viewer: 'Viewers can look but not change anything in this workspace',
  member: 'Only the workspace owner can do that'
};

export function access(resource, action) {
  const load = loaders.get(resource);
  if (!load) throw new Error(`No access loader for "${resource}"`);

  return async function checkAccess(req, res, next) {
    const found = await load(req);
    if (!found) throw new NotFoundError();
    const workspace = await Workspace.findById(found.workspaceId);
    if (!workspace) throw new NotFoundError();

    const roles = buildRoleMap(workspace.members);
    const role = roles.get(req.user.id);
    if (!role) throw new NotFoundError();
    if (!can(role, action)) throw new ForbiddenError(FORBIDDEN_MESSAGES[role]);

    // The resource first: for resource 'workspace' (doc null) the loaded
    // workspace must win, not be overwritten.
    req.access = { [resource]: found.doc, workspace, roles, role };
    next();
  };
}
