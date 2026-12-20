// Workspaces and their members. Roles are checked before these run
// (middleware/access.js); here only the business rules remain, such as
// "a workspace always keeps at least one owner".
import mongoose from 'mongoose';
import { Workspace } from '../models/workspace.js';
import { permissionsFor } from '../lib/permissions.js';
import { validData } from '../validators/common.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../errors/app-error.js';
import { deleteWorkspaceContent, removeMemberFromContent } from '../services/cleanup.js';
import appEvents, { EVENTS } from '../services/events.js';

const MEMBER_FIELDS = 'name email';

// The client gets the caller's role and allowed actions with every workspace,
// so it can hide buttons without keeping its own copy of the rules.
export function presentWorkspace(workspace, userId) {
  const json = workspace.toJSON();
  const me = workspace.members.find(function isMe(member) {
    return String(member.user._id || member.user) === String(userId);
  });
  json.myRole = me ? me.role : null;
  json.permissions = me ? permissionsFor(me.role) : [];
  json.members = workspace.members.map(function toMember(member) {
    const user = member.user && member.user.name ? member.user.toPublic() : { id: String(member.user) };
    return { user, role: member.role, joinedAt: member.joinedAt };
  });
  json.memberCount = workspace.members.length;
  return json;
}

export async function listMine(req, res) {
  const workspaces = await Workspace.find({ 'members.user': req.user.id })
    .sort({ updatedAt: -1 })
    .populate('members.user', MEMBER_FIELDS);
  res.json({ workspaces: workspaces.map(function present(workspace) { return presentWorkspace(workspace, req.user.id); }) });
}

export async function create(req, res) {
  const { name, description } = validData(req);
  // The creator is the first owner.
  const workspace = await Workspace.create({
    name,
    description,
    createdBy: req.user.id,
    members: [{ user: req.user.id, role: 'owner' }]
  });
  await workspace.populate('members.user', MEMBER_FIELDS);
  res.status(201).json({ workspace: presentWorkspace(workspace, req.user.id) });
}

export async function getOne(req, res) {
  const { workspace } = req.access;
  await workspace.populate('members.user', MEMBER_FIELDS);
  res.json({ workspace: presentWorkspace(workspace, req.user.id) });
}

export async function update(req, res) {
  const { workspace } = req.access;
  Object.assign(workspace, validData(req));
  await workspace.save();
  await workspace.populate('members.user', MEMBER_FIELDS);
  const presented = presentWorkspace(workspace, req.user.id);
  appEvents.emit(EVENTS.WORKSPACE_CHANGED, { workspaceId: String(workspace._id), actorId: req.user.id });
  res.json({ workspace: presented });
}

export async function remove(req, res) {
  const { workspace } = req.access;
  // Read before deleting: the socket layer tells these people it's gone.
  const memberIds = workspace.members.map(function id(m) { return String(m.user._id || m.user); });
  await deleteWorkspaceContent(workspace._id);
  await workspace.deleteOne();
  appEvents.emit(EVENTS.WORKSPACE_DELETED, { workspaceId: String(workspace._id), actorId: req.user.id, memberIds });
  res.status(204).end();
}

// Changes a member's role. The "keep one owner" rule is in the query itself:
// demoting an owner only matches if ANOTHER owner exists at that moment.
// Checking in JavaScript first and writing afterwards would let two owners
// demote each other at the same time and leave the workspace with none.
export async function changeRole(req, res) {
  const { workspace, roles } = req.access;
  const { userId } = req.params;
  const { role } = validData(req);
  const current = roles.get(userId);
  if (!current) throw new NotFoundError('That person is not a member of this workspace');

  const filter = { _id: workspace._id, 'members.user': userId };
  if (current === 'owner' && role !== 'owner') {
    filter.members = { $elemMatch: { role: 'owner', user: { $ne: new mongoose.Types.ObjectId(userId) } } };
  }
  const result = await Workspace.updateOne(filter, { $set: { 'members.$[m].role': role } }, { arrayFilters: [{ 'm.user': new mongoose.Types.ObjectId(userId) }] });
  if (result.matchedCount === 0) throw new ConflictError('A workspace needs at least one owner. Make someone else an owner first');

  const updated = await Workspace.findById(workspace._id).populate('members.user', MEMBER_FIELDS);
  appEvents.emit(EVENTS.MEMBERS_CHANGED, { workspaceId: String(workspace._id), actorId: req.user.id, userId, role });
  res.json({ workspace: presentWorkspace(updated, req.user.id) });
}

// Removes a member. Owners can remove anyone; anyone can remove themselves
// (leave). The same atomic "another owner exists" guard as above.
export async function removeMember(req, res) {
  const { workspace, roles, role: myRole } = req.access;
  const { userId } = req.params;
  const leaving = userId === req.user.id;
  if (!leaving && myRole !== 'owner') throw new ForbiddenError('Only the workspace owner can remove members');
  const current = roles.get(userId);
  if (!current) throw new NotFoundError('That person is not a member of this workspace');

  const filter = { _id: workspace._id };
  if (current === 'owner') {
    filter.members = { $elemMatch: { role: 'owner', user: { $ne: new mongoose.Types.ObjectId(userId) } } };
  }
  const result = await Workspace.updateOne(filter, { $pull: { members: { user: userId } } });
  if (result.modifiedCount === 0) {
    throw new ConflictError(leaving ? 'You are the only owner. Make someone else an owner before leaving' : 'A workspace needs at least one owner');
  }
  // Their name shouldn't stay on cards they can no longer open.
  await removeMemberFromContent(workspace._id, userId);
  appEvents.emit(EVENTS.MEMBERS_CHANGED, { workspaceId: String(workspace._id), actorId: req.user.id, userId, role: null });
  res.status(204).end();
}
