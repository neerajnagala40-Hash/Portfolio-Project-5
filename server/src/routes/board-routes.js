import express from 'express';
import { access } from '../middleware/access.js';
import '../middleware/loaders.js';
import { rejectInvalid } from '../validators/common.js';
import * as rules from '../validators/board-validators.js';
import { workspaceIdRule } from '../validators/workspace-validators.js';
import * as boards from '../controllers/boards-controller.js';
import * as lists from '../controllers/lists-controller.js';
import * as cards from '../controllers/cards-controller.js';

// Validation first (cheap, no database), then access (two reads), then the
// controller: a malformed request never costs a database lookup.
export function createBoardRouter() {
  const router = express.Router();

  router.get('/workspaces/:workspaceId/boards', workspaceIdRule, rejectInvalid, access('workspace', 'board.view'), boards.listForWorkspace);
  router.post('/workspaces/:workspaceId/boards', rules.createBoardRules, rejectInvalid, access('workspace', 'board.create'), boards.create);
  router.get('/boards/:boardId', rules.boardIdRule, rejectInvalid, access('board', 'board.view'), boards.getOne);
  router.patch('/boards/:boardId', rules.updateBoardRules, rejectInvalid, access('board', 'board.update'), boards.update);
  router.delete('/boards/:boardId', rules.boardIdRule, rejectInvalid, access('board', 'board.delete'), boards.remove);

  router.post('/boards/:boardId/lists', rules.createListRules, rejectInvalid, access('board', 'list.write'), lists.create);
  router.patch('/lists/:listId', rules.updateListRules, rejectInvalid, access('list', 'list.write'), lists.update);
  router.post('/lists/:listId/move', rules.moveListRules, rejectInvalid, access('list', 'list.write'), lists.move);
  router.delete('/lists/:listId', rules.listIdRule, rejectInvalid, access('list', 'list.write'), lists.remove);

  router.post('/lists/:listId/cards', rules.createCardRules, rejectInvalid, access('list', 'card.write'), cards.create);
  router.get('/cards/:cardId', rules.cardIdRule, rejectInvalid, access('card', 'board.view'), cards.getOne);
  router.patch('/cards/:cardId', rules.updateCardRules, rejectInvalid, access('card', 'card.write'), cards.update);
  router.post('/cards/:cardId/move', rules.moveCardRules, rejectInvalid, access('card', 'card.write'), cards.move);
  router.delete('/cards/:cardId', rules.cardIdRule, rejectInvalid, access('card', 'card.write'), cards.remove);
  return router;
}
