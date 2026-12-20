// Multer for attachments: memory storage (the bytes go straight to GridFS,
// never to Render's temporary disk), one file of at most 5 MB.
// Runs AFTER the permission check, so a viewer's or stranger's 5 MB upload
// is refused before it is read into memory.
import multer from 'multer';
import { LIMITS } from '../lib/card-fields.js';
import { BadRequestError } from '../errors/app-error.js';

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.attachmentBytes, files: 1, fields: 5, parts: 6 }
}).single('file');

export default function uploadOne(req, res, next) {
  parser(req, res, function afterParse(error) {
    if (error) return next(error);
    if (!req.file) return next(new BadRequestError('Choose a file to upload (form field "file")'));
    next();
  });
}
