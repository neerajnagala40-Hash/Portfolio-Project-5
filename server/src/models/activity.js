// The activity log: one row per change on a board ("Max moved 'Fix login'
// from To do to Doing"). Written by an event listener, never by controllers.
import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';

const activitySchema = new mongoose.Schema({
  board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
  workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // The actor's name at the time: the log still reads well after they leave.
  actorName: { type: String, required: true },
  type: { type: String, required: true },
  card: { type: mongoose.Schema.Types.ObjectId, ref: 'Card', default: null },
  list: { type: mongoose.Schema.Types.ObjectId, ref: 'List', default: null },
  // Human-readable line, built when the change happened (titles may change later).
  summary: { type: String, required: true, maxlength: 500 },
  // Small before/after details (e.g. { from: 'To do', to: 'Doing' }).
  data: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: { createdAt: true, updatedAt: false } });

// Newest first per board (the log), and per card (the card's history).
activitySchema.index({ board: 1, createdAt: -1, _id: -1 });
activitySchema.index({ card: 1, createdAt: -1 });
activitySchema.plugin(toJsonPlugin);

export const Activity = mongoose.models.Activity || mongoose.model('Activity', activitySchema);
