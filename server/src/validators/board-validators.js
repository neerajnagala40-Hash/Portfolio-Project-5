import { body } from 'express-validator';
import { idBody, idParam, textRule } from './common.js';
import { BOARD_COLORS, LABEL_COLORS, LIMITS, PRIORITIES } from '../lib/card-fields.js';

function indexRule() {
  return body('index').optional().isInt({ min: 0, max: 10_000 }).withMessage('index must be a whole number, 0 or more').toInt();
}

// typeof check, not isBoolean(): "false" (a string) must not count as a value.
function booleanRule(field, { optional = true } = {}) {
  const chain = body(field);
  if (optional) chain.optional();
  return chain.custom(function isBool(value) { return typeof value === 'boolean'; }).withMessage(`${field} must be true or false`);
}

export const boardIdRule = [idParam('boardId')];
export const listIdRule = [idParam('listId')];
export const cardIdRule = [idParam('cardId')];

export const createBoardRules = [
  idParam('workspaceId'),
  textRule('title', 'Title', { min: 1, max: 80 }),
  textRule('description', 'Description', { min: 0, max: 500, optional: true }),
  body('color').optional().isString().bail().isIn(BOARD_COLORS).withMessage(`Colour must be one of ${BOARD_COLORS.join(', ')}`),
  booleanRule('defaultLists')
];

export const updateBoardRules = [
  idParam('boardId'),
  textRule('title', 'Title', { min: 1, max: 80, optional: true }),
  textRule('description', 'Description', { min: 0, max: 500, optional: true }),
  body('color').optional().isString().bail().isIn(BOARD_COLORS).withMessage(`Colour must be one of ${BOARD_COLORS.join(', ')}`)
];

export const createListRules = [idParam('boardId'), textRule('title', 'Title', { min: 1, max: 80 }), indexRule()];
export const updateListRules = [idParam('listId'), textRule('title', 'Title', { min: 1, max: 80 })];
export const moveListRules = [idParam('listId'), body('index').exists().withMessage('index is required').bail().isInt({ min: 0, max: 10_000 }).withMessage('index must be a whole number, 0 or more').toInt()];

// Dates arrive as ISO strings; null clears the date.
function dueDateRule() {
  return body('dueDate').optional()
    .custom(function validDate(value) {
      if (value === null) return true;
      if (typeof value !== 'string') return false;
      const time = Date.parse(value);
      return !Number.isNaN(time) && time > Date.UTC(2000, 0, 1) && time < Date.UTC(2100, 0, 1);
    }).withMessage('Due date must be a date between 2000 and 2100, or null').bail()
    .customSanitizer(function toDate(value) { return value === null ? null : new Date(value); });
}

function assigneesRule() {
  return body('assignees').optional()
    .isArray({ max: LIMITS.assignees }).withMessage(`At most ${LIMITS.assignees} assignees`).bail()
    .custom(function allIds(list) { return list.every(function isId(id) { return typeof id === 'string' && /^[a-f\d]{24}$/i.test(id); }); })
    .withMessage('Assignees must be user ids').bail()
    // Duplicates removed: assigning the same person twice means once.
    .customSanitizer(function unique(list) { return [...new Set(list.map(function lower(id) { return id.toLowerCase(); }))]; });
}

function labelsRule() {
  return body('labels').optional()
    .isArray({ max: LIMITS.labels }).withMessage(`At most ${LIMITS.labels} labels`).bail()
    .custom(function shape(list) {
      return list.every(function isLabel(label) {
        return label && typeof label === 'object' && LABEL_COLORS.includes(label.color)
          && (label.name === undefined || (typeof label.name === 'string' && label.name.trim().length <= LIMITS.labelName));
      });
    }).withMessage(`Each label needs a colour (${LABEL_COLORS.join(', ')}) and a name of at most ${LIMITS.labelName} characters`).bail()
    // Rebuilt from known keys only: nothing else in the objects is stored.
    .customSanitizer(function clean(list) { return list.map(function label(l) { return { name: (l.name || '').trim(), color: l.color }; }); });
}

function cardFieldRules({ create }) {
  return [
    textRule('title', 'Title', { min: 1, max: LIMITS.titleMax, optional: !create }),
    textRule('description', 'Description', { min: 0, max: LIMITS.descriptionMax, optional: true }),
    dueDateRule(),
    body('priority').optional().isString().bail().isIn(PRIORITIES).withMessage(`Priority must be one of ${PRIORITIES.join(', ')}`),
    booleanRule('done'),
    assigneesRule(),
    labelsRule()
  ];
}

export const createCardRules = [idParam('listId'), ...cardFieldRules({ create: true }), indexRule()];
export const updateCardRules = [idParam('cardId'), ...cardFieldRules({ create: false })];
export const moveCardRules = [
  idParam('cardId'),
  idBody('listId', { optional: true }),
  body('index').exists().withMessage('index is required').bail().isInt({ min: 0, max: 10_000 }).withMessage('index must be a whole number, 0 or more').toInt()
];
