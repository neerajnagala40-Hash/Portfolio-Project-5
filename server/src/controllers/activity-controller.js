// A board's activity log, newest first, paged; optionally one card's history.
import { Activity } from '../models/activity.js';
import { parsePagination, pageMeta } from '../lib/pagination.js';

export async function listForBoard(req, res) {
  const { board } = req.access;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 30, maxLimit: 100 });
  const filter = { board: board._id };
  if (req.query.cardId) filter.card = req.query.cardId;
  const [items, total] = await Promise.all([
    Activity.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
    Activity.countDocuments(filter)
  ]);
  res.json({ activity: items.map(function toJson(item) { return item.toJSON(); }), meta: pageMeta(total, page, limit) });
}
