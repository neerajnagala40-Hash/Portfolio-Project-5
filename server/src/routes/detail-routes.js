import express from 'express';
import { access } from '../middleware/access.js';
import '../middleware/loaders.js';
import uploadOne from '../middleware/upload.js';
import { rejectInvalid } from '../validators/common.js';
import * as rules from '../validators/detail-validators.js';
import * as checklist from '../controllers/checklist-controller.js';
import * as comments from '../controllers/comments-controller.js';
import * as attachments from '../controllers/attachments-controller.js';
import * as activity from '../controllers/activity-controller.js';

export function createDetailRouter() {
  const router = express.Router();

  router.post('/cards/:cardId/checklist', rules.addItemRules, rejectInvalid, access('card', 'card.write'), checklist.addItem);
  router.patch('/cards/:cardId/checklist/:itemId', rules.updateItemRules, rejectInvalid, access('card', 'card.write'), checklist.updateItem);
  router.delete('/cards/:cardId/checklist/:itemId', rules.itemRules, rejectInvalid, access('card', 'card.write'), checklist.removeItem);

  router.get('/cards/:cardId/comments', rules.listCommentsRules, rejectInvalid, access('card', 'board.view'), comments.list);
  router.post('/cards/:cardId/comments', rules.createCommentRules, rejectInvalid, access('card', 'comment.create'), comments.create);
  router.patch('/comments/:commentId', rules.updateCommentRules, rejectInvalid, access('comment', 'comment.create'), comments.update);
  router.delete('/comments/:commentId', rules.commentIdRules, rejectInvalid, access('comment', 'comment.create'), comments.remove);

  // Permission check before Multer reads the body (see middleware/upload.js).
  router.post('/cards/:cardId/attachments', rules.uploadRules, rejectInvalid, access('card', 'attachment.write'), uploadOne, attachments.upload);
  router.get('/cards/:cardId/attachments/:attachmentId', rules.attachmentRules, rejectInvalid, access('card', 'board.view'), attachments.download);
  router.delete('/cards/:cardId/attachments/:attachmentId', rules.attachmentRules, rejectInvalid, access('card', 'attachment.write'), attachments.remove);

  router.get('/boards/:boardId/activity', rules.activityRules, rejectInvalid, access('board', 'board.view'), activity.listForBoard);
  return router;
}
