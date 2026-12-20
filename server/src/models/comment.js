import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { LIMITS } from '../lib/card-fields.js';

const commentSchema = new mongoose.Schema({
  card: { type: mongoose.Schema.Types.ObjectId, ref: 'Card', required: true },
  board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
  workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: [true, 'Write something first'], trim: true, minlength: 1, maxlength: LIMITS.commentText },
  editedAt: { type: Date, default: null }
}, { timestamps: true });

// A card's comments, newest first, paged.
commentSchema.index({ card: 1, createdAt: -1 });
commentSchema.plugin(toJsonPlugin);

export const Comment = mongoose.models.Comment || mongoose.model('Comment', commentSchema);
