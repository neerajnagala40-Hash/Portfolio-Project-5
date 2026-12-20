// Deleting a workspace, board, list or card touches several collections.
// MongoDB has no foreign keys, so the app removes what depends on a document
// itself. Kept in one file so every delete path cleans up the same way.
// Order: children first, so a crash halfway leaves orphans that are harmless
// (unreachable) rather than parents pointing at missing children.
import { Invite } from '../models/invite.js';
import { Board } from '../models/board.js';
import { List } from '../models/list.js';
import { Card } from '../models/card.js';
import { Comment } from '../models/comment.js';
import { Activity } from '../models/activity.js';
import { deleteFile } from './files.js';

// cards: documents or lean objects with _id and attachments[].fileId.
export async function deleteCardsContent(cards) {
  if (cards.length === 0) return;
  const ids = cards.map(function id(card) { return card._id; });
  const fileIds = cards.flatMap(function files(card) { return (card.attachments || []).map(function fileId(a) { return a.fileId; }); });
  await Promise.all(fileIds.map(deleteFile));
  await Comment.deleteMany({ card: { $in: ids } });
}

export async function deleteBoardContent(boardId) {
  const cards = await Card.find({ board: boardId }).select('_id attachments.fileId').lean();
  await deleteCardsContent(cards);
  await Promise.all([Card.deleteMany({ board: boardId }), List.deleteMany({ board: boardId }), Activity.deleteMany({ board: boardId })]);
}

export async function deleteWorkspaceContent(workspaceId) {
  const boards = await Board.find({ workspace: workspaceId }).select('_id').lean();
  for (const board of boards) await deleteBoardContent(board._id);
  await Promise.all([Board.deleteMany({ workspace: workspaceId }), Invite.deleteMany({ workspace: workspaceId })]);
}

// A removed member is unassigned from every card in that workspace.
export async function removeMemberFromContent(workspaceId, userId) {
  await Card.updateMany({ workspace: workspaceId, assignees: userId }, { $pull: { assignees: userId }, $inc: { version: 1 } });
}
