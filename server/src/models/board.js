import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { BOARD_COLORS } from '../lib/card-fields.js';

const boardSchema = new mongoose.Schema({
  workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
  title: { type: String, required: [true, 'Title is required'], trim: true, minlength: 1, maxlength: 80 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  color: { type: String, enum: BOARD_COLORS, default: 'blue' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Bumped on every change; clients ignore a socket event older than what they have.
  version: { type: Number, default: 1 }
}, { timestamps: true });

boardSchema.plugin(toJsonPlugin);

export const Board = mongoose.models.Board || mongoose.model('Board', boardSchema);
