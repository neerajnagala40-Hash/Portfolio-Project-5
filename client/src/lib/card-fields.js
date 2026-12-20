// Card vocabularies shared by the schema, the validators and the urgent-task
// ranking (pure, so the client could use the same lists).
export const PRIORITIES = Object.freeze(['low', 'medium', 'high', 'urgent']);
// Lower rank = more urgent (used as a heap key).
export const PRIORITY_RANK = Object.freeze({ urgent: 0, high: 1, medium: 2, low: 3 });

// Label colours are names, not hex codes: the client maps each to a colour
// pair checked for contrast (WCAG AA), so a user can't pick unreadable text.
export const LABEL_COLORS = Object.freeze(['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink']);
export const BOARD_COLORS = Object.freeze(['blue', 'green', 'purple', 'orange', 'teal', 'gray']);

export const LIMITS = Object.freeze({
  titleMax: 200,
  descriptionMax: 10_000,
  labels: 8,
  labelName: 24,
  assignees: 10,
  checklistItems: 50,
  checklistText: 200,
  attachments: 10,
  attachmentBytes: 5 * 1024 * 1024,
  commentText: 5_000,
  listsPerBoard: 50,
  cardsPerList: 500
});
