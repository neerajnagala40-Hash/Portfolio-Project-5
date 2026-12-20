// Invitations by email. Flow: an owner invites an address with a role → the
// invite stores a hashed random token, valid 7 days → the email links to the
// React app with the token in the URL fragment (#token=…, which browsers
// never send to a server, so it can't end up in a log) → the person logs in
// or registers with that address → accepts.
import { Invite } from '../models/invite.js';
import { User } from '../models/user.js';
import { Workspace } from '../models/workspace.js';
import config from '../config/index.js';
import logger from '../config/logger.js';
import { createToken, hashToken } from '../lib/secure-token.js';
import { inviteEmail } from '../lib/email-templates.js';
import { sendEmail, isDemoAddress } from '../services/email.js';
import { validData } from '../validators/common.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../errors/app-error.js';
import appEvents, { EVENTS } from '../services/events.js';

const INVITE_DAYS = 7;

function inviteLink(token) {
  return `${config.clientUrl}/invite#token=${token}`;
}

async function presentInvite(invite) {
  await invite.populate([{ path: 'workspace', select: 'name' }, { path: 'invitedBy', select: 'name' }]);
  return {
    id: String(invite._id),
    email: invite.email,
    role: invite.role,
    expiresAt: invite.expiresAt,
    createdAt: invite.createdAt,
    workspace: invite.workspace ? { id: String(invite.workspace._id), name: invite.workspace.name } : null,
    invitedBy: invite.invitedBy ? { id: String(invite.invitedBy._id), name: invite.invitedBy.name } : null
  };
}

function liveInvite(filter) {
  return Invite.findOne({ ...filter, expiresAt: { $gt: new Date() } });
}

export async function create(req, res) {
  const { workspace, roles } = req.access;
  const { email, role } = validData(req);

  const existingUser = await User.findOne({ email });
  if (existingUser && roles.has(String(existingUser._id))) {
    throw new ConflictError('That person is already a member of this workspace');
  }

  const token = createToken();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
  // Upsert on (workspace, email): re-inviting replaces the token, so only
  // the newest link works.
  const invite = await Invite.findOneAndUpdate(
    { workspace: workspace._id, email },
    { $set: { role, tokenHash: hashToken(token), invitedBy: req.user.id, expiresAt } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
  const link = inviteLink(token);

  // Sent after the response, so a slow mail server doesn't make the owner
  // wait; a failure is logged. The link is also returned to the owner, who
  // can share it another way (and must, for the demo's made-up addresses).
  const message = inviteEmail({ inviterName: req.user.name, workspaceName: workspace.name, role, link, expiresAt });
  sendEmail({ to: email, ...message }).catch(function logEmailFailure(error) {
    logger.error('Invite email failed', { error: error.message, inviteId: String(invite._id) });
  });

  res.status(201).json({ invite: await presentInvite(invite), inviteUrl: link, emailed: !isDemoAddress(email) });
}

export async function listForWorkspace(req, res) {
  const invites = await Invite.find({ workspace: req.access.workspace._id, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  res.json({ invites: await Promise.all(invites.map(presentInvite)) });
}

export async function revoke(req, res) {
  const result = await Invite.deleteOne({ _id: req.params.inviteId, workspace: req.access.workspace._id });
  if (result.deletedCount === 0) throw new NotFoundError('That invite no longer exists');
  res.status(204).end();
}

// Invites waiting for the logged-in user's address (shown on the home page).
export async function listMine(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) throw new NotFoundError();
  const invites = await Invite.find({ email: user.email, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  res.json({ invites: await Promise.all(invites.map(presentInvite)) });
}

// Public: who invited whom to what, so the invite page can say so before
// the person has an account. Knowing the token is the permission.
export async function preview(req, res) {
  const { token } = validData(req);
  const invite = await liveInvite({ tokenHash: hashToken(token) });
  if (!invite) throw new NotFoundError('This invitation has expired or was replaced by a newer one');
  const accountExists = Boolean(await User.exists({ email: invite.email }));
  res.json({ invite: await presentInvite(invite), accountExists });
}

async function join(invite, user) {
  // The invite is for one address: a forwarded link doesn't let someone else in.
  if (invite.email !== user.email) {
    throw new ForbiddenError(`This invitation is for ${invite.email}. Log in with that address to accept it`);
  }
  // $ne guard: accepting twice (double click, two tabs) adds the member once.
  await Workspace.updateOne(
    { _id: invite.workspace, 'members.user': { $ne: user._id } },
    { $push: { members: { user: user._id, role: invite.role } } }
  );
  await invite.deleteOne();
  const workspace = await Workspace.findById(invite.workspace);
  if (!workspace) throw new NotFoundError('That workspace no longer exists');
  appEvents.emit(EVENTS.MEMBERS_CHANGED, { workspaceId: String(workspace._id), actorId: String(user._id), userId: String(user._id), role: invite.role });
  return workspace;
}

export async function acceptByToken(req, res) {
  const { token } = validData(req);
  const [invite, user] = await Promise.all([liveInvite({ tokenHash: hashToken(token) }), User.findById(req.user.id)]);
  if (!invite || !user) throw new NotFoundError('This invitation has expired or was replaced by a newer one');
  const workspace = await join(invite, user);
  res.json({ workspace: { id: String(workspace._id), name: workspace.name } });
}

export async function acceptById(req, res) {
  const user = await User.findById(req.user.id);
  const invite = user && await liveInvite({ _id: req.params.inviteId, email: user.email });
  if (!invite) throw new NotFoundError('This invitation has expired or was replaced by a newer one');
  const workspace = await join(invite, user);
  res.json({ workspace: { id: String(workspace._id), name: workspace.name } });
}

export async function decline(req, res) {
  const user = await User.findById(req.user.id);
  const result = user ? await Invite.deleteOne({ _id: req.params.inviteId, email: user.email }) : { deletedCount: 0 };
  if (result.deletedCount === 0) throw new NotFoundError('That invite no longer exists');
  res.status(204).end();
}
