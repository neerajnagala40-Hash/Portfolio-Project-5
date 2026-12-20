// One import that registers every model (tests, seed, server).
import { User } from './user.js';
import { RefreshToken } from './refresh-token.js';
import { Workspace } from './workspace.js';
import { Invite } from './invite.js';

const models = { User, RefreshToken, Workspace, Invite };

export function registerModels() {
  return models;
}

export { User, RefreshToken, Workspace, Invite };
