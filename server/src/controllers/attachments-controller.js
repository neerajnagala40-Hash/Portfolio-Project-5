// File attachments: bytes in GridFS, a small record on the card.
import { Card } from '../models/card.js';
import { LIMITS } from '../lib/card-fields.js';
import { detectFileType, safeFilename, contentDisposition, ALLOWED_DESCRIPTION } from '../lib/file-types.js';
import { saveFile, deleteFile, openDownloadStream } from '../services/files.js';
import { ConflictError, NotFoundError, UnsupportedMediaTypeError } from '../errors/app-error.js';
import logger from '../config/logger.js';
import { announce } from '../services/board-events.js';

export async function upload(req, res) {
  const { card: before } = req.access;
  const detected = detectFileType(req.file.buffer);
  if (!detected) throw new UnsupportedMediaTypeError(`Only ${ALLOWED_DESCRIPTION} files can be attached`);
  if (before.attachments.length >= LIMITS.attachments) throw new ConflictError(`A card can have at most ${LIMITS.attachments} attachments`);

  const filename = safeFilename(req.file.originalname, detected.ext);
  const fileId = await saveFile(req.file.buffer, { filename, contentType: detected.type, metadata: { card: String(before._id), uploadedBy: req.user.id } });

  // Re-checked atomically: two uploads at once can't both take the last slot.
  const card = await Card.findOneAndUpdate(
    { _id: before._id, [`attachments.${LIMITS.attachments - 1}`]: { $exists: false } },
    { $push: { attachments: { fileId, filename, contentType: detected.type, size: req.file.size, uploadedBy: req.user.id } }, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!card) {
    // The card filled up (or was deleted) meanwhile: don't leave the file behind.
    await deleteFile(fileId);
    throw new ConflictError(`A card can have at most ${LIMITS.attachments} attachments`);
  }
  const attachment = card.attachments[card.attachments.length - 1];
  announce(req, 'card.updated', {
    boardId: card.board,
    payload: { card: card.toJSON() },
    activity: { summary: `${req.user.name} attached "${filename}" to "${card.title}"`, cardId: card._id, listId: card.list }
  });
  res.status(201).json({ attachment: attachment.toJSON(), card: card.toJSON() });
}

export async function download(req, res) {
  const { card } = req.access;
  const attachment = card.attachments.id(req.params.attachmentId);
  if (!attachment) throw new NotFoundError('That attachment no longer exists');

  // Always a download, never shown inline, with the type we detected: an
  // uploaded HTML or SVG file can't run as a page on our origin.
  res.setHeader('Content-Type', attachment.contentType);
  res.setHeader('Content-Disposition', contentDisposition(attachment.filename));
  res.setHeader('Content-Length', String(attachment.size));
  res.setHeader('Cache-Control', 'private, no-store');

  const stream = openDownloadStream(attachment.fileId);
  stream.on('error', function onStreamError(error) {
    logger.error('Attachment stream failed', { error: error.message, attachmentId: String(attachment._id) });
    if (!res.headersSent) {
      res.removeHeader('Content-Disposition');
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'The file is missing' } });
    } else {
      res.destroy(error);
    }
  });
  stream.pipe(res);
}

export async function remove(req, res) {
  const { card: before } = req.access;
  const attachment = before.attachments.id(req.params.attachmentId);
  if (!attachment) throw new NotFoundError('That attachment no longer exists');
  const card = await Card.findOneAndUpdate(
    { _id: before._id },
    { $pull: { attachments: { _id: attachment._id } }, $inc: { version: 1 } },
    { returnDocument: 'after' }
  );
  await deleteFile(attachment.fileId);
  announce(req, 'card.updated', {
    boardId: card.board,
    payload: { card: card.toJSON() },
    activity: { summary: `${req.user.name} removed the attachment "${attachment.filename}" from "${card.title}"`, cardId: card._id, listId: card.list }
  });
  res.json({ card: card.toJSON() });
}
