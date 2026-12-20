// Boards inside a workspace. GET /boards/:id returns everything a board page
// needs in one response (board, lists, cards, members), so the page renders
// after one request instead of a waterfall of them.
import { Board } from '../models/board.js';
import { List } from '../models/list.js';
import { Card } from '../models/card.js';
import { STEP } from '../lib/positions.js';
import { permissionsFor } from '../lib/permissions.js';
import { validData } from '../validators/common.js';
import { deleteBoardContent } from '../services/cleanup.js';
import { announce } from '../services/board-events.js';

const DEFAULT_LISTS = ['To do', 'Doing', 'Done'];

export async function listForWorkspace(req, res) {
  const boards = await Board.find({ workspace: req.access.workspace._id }).sort({ createdAt: 1 });
  // Card counts for the workspace page in one aggregation, not one query per board.
  const counts = await Card.aggregate([
    { $match: { workspace: req.access.workspace._id } },
    { $group: { _id: '$board', total: { $sum: 1 }, open: { $sum: { $cond: ['$done', 0, 1] } } } }
  ]);
  const byBoard = new Map(counts.map(function entry(c) { return [String(c._id), c]; }));
  res.json({
    boards: boards.map(function present(board) {
      const count = byBoard.get(String(board._id));
      return { ...board.toJSON(), cardCount: count ? count.total : 0, openCardCount: count ? count.open : 0 };
    })
  });
}

export async function create(req, res) {
  const { workspace } = req.access;
  const { title, description, color, defaultLists = true } = validData(req);
  const board = await Board.create({ workspace: workspace._id, title, description, color, createdBy: req.user.id });
  if (defaultLists) {
    // A new board starts usable: To do / Doing / Done.
    await List.insertMany(DEFAULT_LISTS.map(function toList(listTitle, i) {
      return { board: board._id, workspace: workspace._id, title: listTitle, position: (i + 1) * STEP };
    }));
  }
  res.status(201).json({ board: board.toJSON() });
}

export async function getOne(req, res) {
  const { board, workspace, role } = req.access;
  const [lists, cards] = await Promise.all([
    List.find({ board: board._id }).sort({ position: 1, _id: 1 }),
    Card.find({ board: board._id }).sort({ position: 1, _id: 1 })
  ]);
  await workspace.populate('members.user', 'name email');
  res.json({
    board: board.toJSON(),
    lists: lists.map(function toJson(list) { return list.toJSON(); }),
    cards: cards.map(function toJson(card) { return card.toJSON(); }),
    workspace: { id: String(workspace._id), name: workspace.name },
    members: workspace.members.map(function toMember(member) {
      return { user: member.user.toPublic(), role: member.role };
    }),
    myRole: role,
    permissions: permissionsFor(role)
  });
}

export async function update(req, res) {
  const changes = validData(req);
  const board = await Board.findOneAndUpdate(
    { _id: req.access.board._id },
    { $set: changes, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  announce(req, 'board.updated', {
    boardId: board._id,
    payload: { board: board.toJSON() },
    activity: { summary: `${req.user.name} updated the board settings`, data: { fields: Object.keys(changes) } }
  });
  res.json({ board: board.toJSON() });
}

export async function remove(req, res) {
  const { board } = req.access;
  await deleteBoardContent(board._id);
  await board.deleteOne();
  // No activity row: the log is deleted with the board.
  announce(req, 'board.deleted', { boardId: board._id, payload: { boardId: String(board._id) } });
  res.status(204).end();
}
