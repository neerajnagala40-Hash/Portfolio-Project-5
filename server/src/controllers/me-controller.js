// "My urgent tasks": the signed-in user's open cards across every board of
// every workspace they belong to, most urgent first.
import { Workspace, Board, Card } from '../models/index.js';
import { validData } from '../validators/common.js';
import { topUrgent, isOverdue } from '../lib/urgency.js';

// A safety cap on how many open cards are read for one person; far above
// what anyone has assigned, and it keeps a single request bounded.
const MAX_CANDIDATES = 2000;

export async function urgent(req, res) {
  const { limit = 10 } = validData(req, ['query']);
  const now = Date.now();
  // Only workspaces they are still in: assignments in a workspace they've
  // left were cleaned up, and this guards against anything missed.
  const workspaceIds = (await Workspace.find({ 'members.user': req.user.id }).select('_id').lean()).map(function id(w) { return w._id; });
  // One indexed query ({ assignees, done, dueDate }).
  const cards = await Card.find({ assignees: req.user.id, done: false, workspace: { $in: workspaceIds } })
    .sort({ dueDate: 1 })
    .limit(MAX_CANDIDATES);
  const top = topUrgent(cards, limit, now);
  const boardIds = [...new Set(top.map(function board(card) { return String(card.board); }))];
  const boards = new Map((await Board.find({ _id: { $in: boardIds } }).select('title').lean()).map(function entry(b) { return [String(b._id), b.title]; }));
  res.json({
    cards: top.map(function present(card, index) {
      return { card: card.toJSON(), board: { id: String(card.board), title: boards.get(String(card.board)) || '' }, overdue: isOverdue(card, now), rank: index + 1 };
    }),
    meta: { openAssigned: cards.length, overdue: cards.filter(function late(card) { return isOverdue(card, now); }).length }
  });
}
