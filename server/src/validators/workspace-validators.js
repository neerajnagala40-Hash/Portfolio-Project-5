import { body } from 'express-validator';
import { emailRule, idParam, textRule } from './common.js';
import { ROLES } from '../lib/permissions.js';

export const workspaceIdRule = [idParam('workspaceId')];

export const createWorkspaceRules = [
  textRule('name', 'Name', { min: 2, max: 60 }),
  textRule('description', 'Description', { min: 0, max: 300, optional: true })
];

export const updateWorkspaceRules = [
  idParam('workspaceId'),
  textRule('name', 'Name', { min: 2, max: 60, optional: true }),
  textRule('description', 'Description', { min: 0, max: 300, optional: true })
];

function roleRule() {
  return body('role').isString().bail().isIn(ROLES).withMessage(`Role must be one of ${ROLES.join(', ')}`);
}

export const memberRules = [idParam('workspaceId'), idParam('userId')];
export const changeRoleRules = [...memberRules, roleRule()];

export const createInviteRules = [idParam('workspaceId'), emailRule(), roleRule()];
export const inviteIdRules = [idParam('workspaceId'), idParam('inviteId')];
export const myInviteRules = [idParam('inviteId')];

// Tokens are 43 base64url characters; anything else can't be one of ours.
export const tokenRules = [
  body('token').isString().withMessage('The invitation link is not complete').bail()
    .matches(/^[A-Za-z0-9_-]{43}$/).withMessage('The invitation link is not complete')
];
