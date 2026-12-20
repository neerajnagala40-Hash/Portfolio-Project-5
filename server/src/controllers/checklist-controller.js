// Checklist items inside a card. Each change is one atomic update on the
// card ($push / positional $set / $pull), so two people ticking different
// items at the same time don't overwrite each other's work (as "load the
// card, change the array, save it" would).
import { Card } from '../models/card.js';
import { LIMITS } from '../lib/card-fields.js';
import { validData } from '../validators/common.js';
import { ConflictError, NotFoundError } from '../errors/app-error.js';
import { announce } from '../services/board-events.js';

function updated(req, card, summary) {
  announce(req, 'card.updated', {
    boardId: card.board,
    payload: { card: card.toJSON() },
    activity: summary ? { summary, cardId: card._id, listId: card.list } : null
  });
  return { card: card.toJSON() };
}

export async function addItem(req, res) {
  const { card: before } = req.access;
  const { text } = validData(req);
  // The limit is part of the filter: "the 50th slot is still empty".
  const card = await Card.findOneAndUpdate(
    { _id: before._id, [`checklist.${LIMITS.checklistItems - 1}`]: { $exists: false } },
    { $push: { checklist: { text } }, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!card) throw new ConflictError(`A checklist can have at most ${LIMITS.checklistItems} items`);
  res.status(201).json(updated(req, card, `${req.user.name} added "${text}" to the checklist of "${card.title}"`));
}

export async function updateItem(req, res) {
  const { card: before } = req.access;
  const { text, done } = validData(req);
  const set = {};
  if (text !== undefined) set['checklist.$.text'] = text;
  if (done !== undefined) set['checklist.$.done'] = done;
  const card = await Card.findOneAndUpdate(
    { _id: before._id, 'checklist._id': req.params.itemId },
    { $set: set, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!card) throw new NotFoundError('That checklist item no longer exists');
  const item = card.checklist.id(req.params.itemId);
  // Ticking is worth a log line; fixing a typo isn't.
  const summary = done === undefined ? null : `${req.user.name} ${done ? 'completed' : 'unticked'} "${item.text}" on "${card.title}"`;
  res.json(updated(req, card, summary));
}

export async function removeItem(req, res) {
  const { card: before } = req.access;
  const item = before.checklist.id(req.params.itemId);
  if (!item) throw new NotFoundError('That checklist item no longer exists');
  const card = await Card.findOneAndUpdate(
    { _id: before._id },
    { $pull: { checklist: { _id: req.params.itemId } }, $inc: { version: 1 } },
    { returnDocument: 'after' }
  );
  res.json(updated(req, card, `${req.user.name} removed "${item.text}" from the checklist of "${card.title}"`));
}
