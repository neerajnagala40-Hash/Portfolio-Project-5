import { body, query } from 'express-validator';
import { idParam, pageQuery, textRule } from './common.js';
import { LIMITS } from '../lib/card-fields.js';

export const addItemRules = [idParam('cardId'), textRule('text', 'Item', { min: 1, max: LIMITS.checklistText })];
export const updateItemRules = [
  idParam('cardId'), idParam('itemId'),
  textRule('text', 'Item', { min: 1, max: LIMITS.checklistText, optional: true }),
  body('done').optional().custom(function isBool(value) { return typeof value === 'boolean'; }).withMessage('done must be true or false'),
  body().custom(function something(value) { return value && (value.text !== undefined || value.done !== undefined); }).withMessage('Send text or done')
];
export const itemRules = [idParam('cardId'), idParam('itemId')];

export const listCommentsRules = [idParam('cardId'), ...pageQuery()];
export const createCommentRules = [idParam('cardId'), textRule('text', 'Comment', { min: 1, max: LIMITS.commentText })];
export const updateCommentRules = [idParam('commentId'), textRule('text', 'Comment', { min: 1, max: LIMITS.commentText })];
export const commentIdRules = [idParam('commentId')];

export const uploadRules = [idParam('cardId')];
export const attachmentRules = [idParam('cardId'), idParam('attachmentId')];

export const activityRules = [
  idParam('boardId'), ...pageQuery(),
  query('cardId').optional().isMongoId().withMessage('cardId is not a valid id')
];
