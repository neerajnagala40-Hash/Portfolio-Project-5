import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';

// `workspace` is copied from the board (denormalised) so the permission
// check needs two reads (list, workspace), not three (list, board, workspace).
// It never changes: lists can't move between workspaces.
const listSchema = new mongoose.Schema({
  board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
  workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
  title: { type: String, required: [true, 'Title is required'], trim: true, minlength: 1, maxlength: 80 },
  position: { type: Number, required: true },
  version: { type: Number, default: 1 }
}, { timestamps: true });

// Loading a board reads its lists in order: one index serves both.
listSchema.index({ board: 1, position: 1 });
listSchema.plugin(toJsonPlugin);

export const List = mongoose.models.List || mongoose.model('List', listSchema);
