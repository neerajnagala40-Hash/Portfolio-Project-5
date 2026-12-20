import express from 'express';
import { query } from 'express-validator';
import { rejectInvalid } from '../validators/common.js';
import * as me from '../controllers/me-controller.js';

export function createMeRouter() {
  const router = express.Router();
  router.get('/me/urgent', [
    query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('limit must be a whole number from 1 to 50').toInt()
  ], rejectInvalid, me.urgent);
  return router;
}
