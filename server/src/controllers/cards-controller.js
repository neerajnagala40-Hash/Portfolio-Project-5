// Cards: create, read, update, move, delete.
import { Card } from '../models/card.js';
import { List } from '../models/list.js';
import { LIMITS } from '../lib/card-fields.js';
import { positionAtEnd } from '../lib/positions.js';
import { describeCardUpdate } from '../lib/activity-text.js';
import { placeAt } from '../services/ordering.js';
import { validData } from '../validators/common.js';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/app-error.js';
import { deleteCardsContent } from '../services/cleanup.js';
import { announce } from '../services/board-events.js';

// Assignees must be members who can edit (owners and members): a viewer
// couldn't update a card they're responsible for. The role Map makes each
// check O(1).
function checkAssignees(assignees, roles) {
  if (!assignees) return;
  const invalid = assignees.filter(function cannotEdit(id) {
    const role = roles.get(String(id));
    return role !== 'owner' && role !== 'member';
  });
  if (invalid.length) {
    throw new BadRequestError('Only workspace owners and members can be assigned', { field: 'assignees', invalid });
  }
}

// done ↔ doneAt kept together in one place.
function withDoneAt(changes) {
  if (changes.done === undefined) return changes;
  return { ...changes, doneAt: changes.done ? new Date() : null };
}

// userId → name, for activity lines like "assigned Ann to …" (the workspace
// must be populated with member names first).
function memberNames(workspace) {
  return new Map(workspace.members.filter(function hasName(m) { return m.user && m.user.name; })
    .map(function entry(m) { return [String(m.user._id), m.user.name]; }));
}

export async function create(req, res) {
  const { list, workspace, roles } = req.access;
  const { index, ...fields } = validData(req);
  checkAssignees(fields.assignees, roles);

  const siblings = await Card.find({ list: list._id }).select('position').sort({ position: 1, _id: 1 }).lean();
  if (siblings.length >= LIMITS.cardsPerList) throw new ConflictError(`A list can have at most ${LIMITS.cardsPerList} cards`);

  let card = await Card.create({
    ...withDoneAt(fields),
    board: list.board,
    workspace: workspace._id,
    list: list._id,
    position: positionAtEnd(siblings),
    createdBy: req.user.id
  });
  let reordered = null;
  if (index !== undefined && index < siblings.length) {
    ({ doc: card, reordered } = await placeAt(Card, { list: list._id }, card._id, index));
  }
  announce(req, 'card.created', {
    boardId: list.board,
    payload: { card: card.toJSON(), reordered },
    activity: { summary: `${req.user.name} added "${card.title}" to ${list.title}`, cardId: card._id, listId: list._id }
  });
  res.status(201).json({ card: card.toJSON(), reordered });
}

export async function getOne(req, res) {
  res.json({ card: req.access.card.toJSON() });
}

export async function update(req, res) {
  const { card: before, roles, workspace } = req.access;
  const changes = validData(req);
  checkAssignees(changes.assignees, roles);

  const card = await Card.findOneAndUpdate(
    { _id: before._id },
    { $set: withDoneAt(changes), $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  await workspace.populate('members.user', 'name');
  const described = describeCardUpdate(req.user.name, before, changes, memberNames(workspace));
  announce(req, 'card.updated', {
    boardId: card.board,
    payload: { card: card.toJSON() },
    activity: described && { summary: described.summary, cardId: card._id, listId: card.list, data: { fields: described.fields } }
  });
  res.json({ card: card.toJSON() });
}

export async function move(req, res) {
  const { card: before } = req.access;
  const { listId = String(before.list), index } = validData(req);
  // The target list must be on the same board: a card can't jump to a board
  // (or a workspace) the permission check didn't cover.
  const [fromList, toList] = await Promise.all([
    List.findById(before.list).select('title').lean(),
    String(before.list) === listId ? null : List.findOne({ _id: listId, board: before.board }).select('title').lean()
  ]);
  if (String(before.list) !== listId && !toList) throw new NotFoundError('That list is not on this board');
  if (toList) {
    const count = await Card.countDocuments({ list: listId });
    if (count >= LIMITS.cardsPerList) throw new ConflictError(`A list can have at most ${LIMITS.cardsPerList} cards`);
  }

  const { doc: card, reordered } = await placeAt(Card, { list: listId }, before._id, index, { list: listId });
  const summary = toList
    ? `${req.user.name} moved "${card.title}" from ${fromList ? fromList.title : 'a list'} to ${toList.title}`
    : `${req.user.name} reordered "${card.title}" in ${fromList ? fromList.title : 'its list'}`;
  announce(req, 'card.moved', {
    boardId: card.board,
    payload: { card: card.toJSON(), fromListId: String(before.list), reordered },
    activity: { summary, cardId: card._id, listId: card.list, data: toList ? { from: fromList && fromList.title, to: toList.title } : {} }
  });
  res.json({ card: card.toJSON(), reordered });
}

export async function remove(req, res) {
  const { card } = req.access;
  await deleteCardsContent([card]);
  await card.deleteOne();
  announce(req, 'card.deleted', {
    boardId: card.board,
    payload: { cardId: String(card._id), listId: String(card.list) },
    activity: { summary: `${req.user.name} deleted the card "${card.title}"`, listId: card.list }
  });
  res.status(204).end();
}
