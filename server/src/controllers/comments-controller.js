// Comments on a card, newest first, paged. Live delivery to other viewers
// happens through the board's socket room (announce → sockets).
import { Comment } from '../models/comment.js';
import { Card } from '../models/card.js';
import { can } from '../lib/permissions.js';
import { parsePagination, pageMeta } from '../lib/pagination.js';
import { validData } from '../validators/common.js';
import { ForbiddenError } from '../errors/app-error.js';
import { announce } from '../services/board-events.js';

function excerpt(text) {
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}

function present(comment) {
  const json = comment.toJSON();
  json.author = comment.author && comment.author.name ? comment.author.toPublic() : { id: String(comment.author), name: 'Former member' };
  return json;
}

export async function list(req, res) {
  const { card } = req.access;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const [comments, total] = await Promise.all([
    Comment.find({ card: card._id }).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).populate('author', 'name email'),
    Comment.countDocuments({ card: card._id })
  ]);
  res.json({ comments: comments.map(present), meta: pageMeta(total, page, limit) });
}

export async function create(req, res) {
  const { card } = req.access;
  const { text } = validData(req);
  const comment = await Comment.create({ card: card._id, board: card.board, workspace: card.workspace, author: req.user.id, text });
  // The counter moves with the comment; $inc is atomic, so simultaneous
  // comments are all counted.
  const updated = await Card.findOneAndUpdate({ _id: card._id }, { $inc: { commentCount: 1 } }, { returnDocument: 'after' });
  await comment.populate('author', 'name email');
  const presented = present(comment);
  announce(req, 'comment.created', {
    boardId: card.board,
    payload: { comment: presented, cardId: String(card._id), commentCount: updated.commentCount },
    activity: { summary: `${req.user.name} commented on "${card.title}": "${excerpt(text)}"`, cardId: card._id, listId: card.list }
  });
  res.status(201).json({ comment: presented, commentCount: updated.commentCount });
}

// Authors edit their own comments; nobody else does (not even owners:
// putting words in someone's mouth is worse than deleting them).
export async function update(req, res) {
  const { comment } = req.access;
  if (String(comment.author) !== req.user.id) throw new ForbiddenError('You can only edit your own comments');
  const { text } = validData(req);
  comment.text = text;
  comment.editedAt = new Date();
  await comment.save();
  await comment.populate('author', 'name email');
  const presented = present(comment);
  announce(req, 'comment.updated', { boardId: comment.board, payload: { comment: presented, cardId: String(comment.card) } });
  res.json({ comment: presented });
}

// Authors delete their own; owners can delete anyone's (moderation).
export async function remove(req, res) {
  const { comment, role } = req.access;
  if (String(comment.author) !== req.user.id && !can(role, 'comment.moderate')) {
    throw new ForbiddenError('You can only delete your own comments');
  }
  await comment.deleteOne();
  const card = await Card.findOneAndUpdate({ _id: comment.card, commentCount: { $gt: 0 } }, { $inc: { commentCount: -1 } }, { returnDocument: 'after' });
  announce(req, 'comment.deleted', {
    boardId: comment.board,
    payload: { commentId: String(comment._id), cardId: String(comment.card), commentCount: card ? card.commentCount : 0 }
  });
  res.status(204).end();
}
