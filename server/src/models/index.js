// One import that registers every model (tests, seed, server).
import { User } from './user.js';
import { RefreshToken } from './refresh-token.js';
import { Workspace } from './workspace.js';
import { Invite } from './invite.js';
import { Board } from './board.js';
import { List } from './list.js';
import { Card } from './card.js';
import { Comment } from './comment.js';
import { Activity } from './activity.js';

const models = { User, RefreshToken, Workspace, Invite, Board, List, Card, Comment, Activity };

export function registerModels() {
  return models;
}

export { User, RefreshToken, Workspace, Invite, Board, List, Card, Comment, Activity };
