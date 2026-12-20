// Lists (columns) on a board.
import { List } from '../models/list.js';
import { Card } from '../models/card.js';
import { LIMITS } from '../lib/card-fields.js';
import { positionAtEnd } from '../lib/positions.js';
import { placeAt } from '../services/ordering.js';
import { validData } from '../validators/common.js';
import { ConflictError } from '../errors/app-error.js';
import { deleteCardsContent } from '../services/cleanup.js';
import { announce } from '../services/board-events.js';

export async function create(req, res) {
  const { board, workspace } = req.access;
  const { title, index } = validData(req);
  const siblings = await List.find({ board: board._id }).select('position').sort({ position: 1, _id: 1 }).lean();
  if (siblings.length >= LIMITS.listsPerBoard) throw new ConflictError(`A board can have at most ${LIMITS.listsPerBoard} lists`);

  let list = await List.create({ board: board._id, workspace: workspace._id, title, position: positionAtEnd(siblings) });
  let reordered = null;
  if (index !== undefined && index < siblings.length) {
    ({ doc: list, reordered } = await placeAt(List, { board: board._id }, list._id, index));
  }
  announce(req, 'list.created', {
    boardId: board._id,
    payload: { list: list.toJSON(), reordered },
    activity: { summary: `${req.user.name} added the list "${title}"`, listId: list._id }
  });
  res.status(201).json({ list: list.toJSON(), reordered });
}

export async function update(req, res) {
  const { list: before } = req.access;
  const { title } = validData(req);
  const list = await List.findOneAndUpdate({ _id: before._id }, { $set: { title }, $inc: { version: 1 } }, { returnDocument: 'after', runValidators: true });
  announce(req, 'list.updated', {
    boardId: list.board,
    payload: { list: list.toJSON() },
    activity: before.title === title ? null : { summary: `${req.user.name} renamed the list "${before.title}" to "${title}"`, listId: list._id, data: { from: before.title, to: title } }
  });
  res.json({ list: list.toJSON() });
}

export async function move(req, res) {
  const { list: before } = req.access;
  const { index } = validData(req);
  const { doc: list, reordered } = await placeAt(List, { board: before.board }, before._id, index);
  announce(req, 'list.moved', {
    boardId: list.board,
    payload: { list: list.toJSON(), reordered },
    activity: { summary: `${req.user.name} moved the list "${list.title}"`, listId: list._id }
  });
  res.json({ list: list.toJSON(), reordered });
}

export async function remove(req, res) {
  const { list } = req.access;
  const cards = await Card.find({ list: list._id }).select('_id attachments.fileId').lean();
  await deleteCardsContent(cards);
  await Card.deleteMany({ list: list._id });
  await list.deleteOne();
  announce(req, 'list.deleted', {
    boardId: list.board,
    payload: { listId: String(list._id) },
    activity: { summary: `${req.user.name} deleted the list "${list.title}"${cards.length ? ` and its ${cards.length} card${cards.length === 1 ? '' : 's'}` : ''}`, data: { cards: cards.length } }
  });
  res.status(204).end();
}
