// An invitation to join a workspace, by email. The link's token is random and
// only its hash is stored (like the refresh tokens). Accepted invites are kept
// briefly for the record; pending ones expire after 7 days.
import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { emailField } from './shared.js';
import { ROLES } from '../lib/permissions.js';

const inviteSchema = new mongoose.Schema({
  workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
  email: emailField,
  role: { type: String, enum: ROLES, required: true },
  tokenHash: { type: String, required: true, unique: true },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

// One pending invite per address per workspace: re-inviting replaces it
// (new token, new role, new expiry) instead of piling up links.
inviteSchema.index({ workspace: 1, email: 1 }, { unique: true });
// "Invites waiting for me" looks up by email.
inviteSchema.index({ email: 1 });
// Expired invites disappear by themselves.
inviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

inviteSchema.plugin(toJsonPlugin, { hide: ['tokenHash'] });

export const Invite = mongoose.models.Invite || mongoose.model('Invite', inviteSchema);
