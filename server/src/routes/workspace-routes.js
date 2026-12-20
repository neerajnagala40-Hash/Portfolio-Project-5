import express from 'express';
import { access } from '../middleware/access.js';
import { rejectInvalid } from '../validators/common.js';
import * as rules from '../validators/workspace-validators.js';
import * as workspaces from '../controllers/workspaces-controller.js';
import * as invites from '../controllers/invites-controller.js';

// Every route here runs after authenticate (see routes/index.js).
export function createWorkspaceRouter() {
  const router = express.Router();

  router.get('/workspaces', workspaces.listMine);
  router.post('/workspaces', rules.createWorkspaceRules, rejectInvalid, workspaces.create);
  router.get('/workspaces/:workspaceId', rules.workspaceIdRule, rejectInvalid, access('workspace', 'workspace.view'), workspaces.getOne);
  router.patch('/workspaces/:workspaceId', rules.updateWorkspaceRules, rejectInvalid, access('workspace', 'workspace.update'), workspaces.update);
  router.delete('/workspaces/:workspaceId', rules.workspaceIdRule, rejectInvalid, access('workspace', 'workspace.delete'), workspaces.remove);

  router.patch('/workspaces/:workspaceId/members/:userId', rules.changeRoleRules, rejectInvalid, access('workspace', 'members.manage'), workspaces.changeRole);
  // workspace.view, not members.manage: any member may remove themselves
  // (leave); the controller allows removing others to owners only.
  router.delete('/workspaces/:workspaceId/members/:userId', rules.memberRules, rejectInvalid, access('workspace', 'workspace.view'), workspaces.removeMember);

  router.get('/workspaces/:workspaceId/invites', rules.workspaceIdRule, rejectInvalid, access('workspace', 'invites.manage'), invites.listForWorkspace);
  router.post('/workspaces/:workspaceId/invites', rules.createInviteRules, rejectInvalid, access('workspace', 'invites.manage'), invites.create);
  router.delete('/workspaces/:workspaceId/invites/:inviteId', rules.inviteIdRules, rejectInvalid, access('workspace', 'invites.manage'), invites.revoke);

  router.get('/invites/mine', invites.listMine);
  router.post('/invites/accept', rules.tokenRules, rejectInvalid, invites.acceptByToken);
  router.post('/invites/:inviteId/accept', rules.myInviteRules, rejectInvalid, invites.acceptById);
  router.post('/invites/:inviteId/decline', rules.myInviteRules, rejectInvalid, invites.decline);
  return router;
}
