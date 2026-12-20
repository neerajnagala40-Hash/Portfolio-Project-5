// How access() finds the workspace behind each kind of URL id. Lists, cards
// and comments carry their workspace id (denormalised), so every check is
// two reads: the resource and its workspace.
import { registerLoader } from './access.js';
import { Board } from '../models/board.js';
import { List } from '../models/list.js';
import { Card } from '../models/card.js';
import { Comment } from '../models/comment.js';

function loaderFor(Model, param) {
  return async function loadResource(req) {
    const doc = await Model.findById(req.params[param]);
    return doc ? { workspaceId: doc.workspace, doc } : null;
  };
}

registerLoader('board', loaderFor(Board, 'boardId'));
registerLoader('list', loaderFor(List, 'listId'));
registerLoader('card', loaderFor(Card, 'cardId'));
registerLoader('comment', loaderFor(Comment, 'commentId'));
