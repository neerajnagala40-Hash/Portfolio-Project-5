import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { ROLES } from '../lib/permissions.js';

// Members are embedded (not a separate collection): a workspace has tens of
// members at most, they are always needed together with it (every permission
// check reads them), and one document means one read per request.
const memberSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: { type: String, enum: ROLES, required: true },
  joinedAt: { type: Date, default: Date.now }
}, { _id: false });

const workspaceSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true, minlength: 2, maxlength: 60 },
  description: { type: String, trim: true, maxlength: 300, default: '' },
  members: { type: [memberSchema], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

// "My workspaces" asks for every workspace containing a user: a multikey index
// on the embedded array answers it without scanning all workspaces.
workspaceSchema.index({ 'members.user': 1 });
workspaceSchema.plugin(toJsonPlugin);

export const Workspace = mongoose.models.Workspace || mongoose.model('Workspace', workspaceSchema);
