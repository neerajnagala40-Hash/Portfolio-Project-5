import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { PRIORITIES, LABEL_COLORS, LIMITS } from '../lib/card-fields.js';

function maxItems(limit, label) {
  return { validator: function withinLimit(list) { return list.length <= limit; }, message: `At most ${limit} ${label}` };
}

// Checklist items and attachment records are embedded: they belong to one
// card, are always shown with it and are small. Comments are NOT embedded:
// they can grow without limit (16 MB document cap) and are paged separately.
const checklistItemSchema = new mongoose.Schema({
  text: { type: String, required: true, trim: true, minlength: 1, maxlength: LIMITS.checklistText },
  done: { type: Boolean, default: false }
});

const attachmentSchema = new mongoose.Schema({
  // The bytes live in GridFS (Render's disk is wiped on every restart).
  fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
  filename: { type: String, required: true, maxlength: 200 },
  contentType: { type: String, required: true },
  size: { type: Number, required: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, default: Date.now }
});

// Plugins apply to one schema only: without these, embedded items would come
// out as `_id` while everything else in the API says `id`.
checklistItemSchema.plugin(toJsonPlugin);
attachmentSchema.plugin(toJsonPlugin);

const labelSchema = new mongoose.Schema({
  name: { type: String, trim: true, maxlength: LIMITS.labelName, default: '' },
  color: { type: String, enum: LABEL_COLORS, required: true }
}, { _id: false });

const cardSchema = new mongoose.Schema({
  board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
  workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
  list: { type: mongoose.Schema.Types.ObjectId, ref: 'List', required: true },
  position: { type: Number, required: true },
  title: { type: String, required: [true, 'Title is required'], trim: true, minlength: 1, maxlength: LIMITS.titleMax },
  description: { type: String, trim: true, maxlength: LIMITS.descriptionMax, default: '' },
  assignees: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], validate: maxItems(LIMITS.assignees, 'assignees'), default: [] },
  labels: { type: [labelSchema], validate: maxItems(LIMITS.labels, 'labels'), default: [] },
  dueDate: { type: Date, default: null },
  priority: { type: String, enum: PRIORITIES, default: 'medium' },
  done: { type: Boolean, default: false },
  doneAt: { type: Date, default: null },
  checklist: { type: [checklistItemSchema], validate: maxItems(LIMITS.checklistItems, 'checklist items'), default: [] },
  attachments: { type: [attachmentSchema], validate: maxItems(LIMITS.attachments, 'attachments'), default: [] },
  // A counter instead of counting comments for every card on every board load.
  commentCount: { type: Number, default: 0 },
  // The due date the overdue email was sent for. Changing the due date
  // makes the card eligible again; a second run for the same date doesn't.
  reminderSentFor: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  version: { type: Number, default: 1 }
}, { timestamps: true });

// A board's cards in list order (board load) and a list's cards in order (moves).
cardSchema.index({ board: 1, list: 1, position: 1 });
cardSchema.index({ list: 1, position: 1 });
// "My urgent tasks" and the reminder job: open cards per assignee by due date.
cardSchema.index({ assignees: 1, done: 1, dueDate: 1 });
// The reminder job's sweep: open cards with a due date in the past.
cardSchema.index({ done: 1, dueDate: 1 });
cardSchema.plugin(toJsonPlugin, { hide: ['reminderSentFor'] });

export const Card = mongoose.models.Card || mongoose.model('Card', cardSchema);
