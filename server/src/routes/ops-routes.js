// /ops: a small JSON status page for the owner (uptime, database, live
// connections, last reminder run), behind HTTP basic auth (express-basic-auth).
// Basic auth sends the password with every request, so it's only acceptable
// over HTTPS (Render) and for one admin user. It's switched off (404) unless
// OPS_USER and OPS_PASSWORD are set.
import express from 'express';
import basicAuth from 'express-basic-auth';
import config from '../config/index.js';
import { databaseState } from '../config/database.js';
import { createLoginLimiter, minutesText } from '../middleware/login-limiter.js';
import { NotFoundError, TooManyRequestsError } from '../errors/app-error.js';
import { Workspace, Board, Card, User } from '../models/index.js';
import { socketStats } from '../sockets/index.js';
import { jobStatus } from '../jobs/overdue-reminders.js';

function formatUptime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [days && `${days} d`, (days || hours) && `${hours} h`, `${minutes} min`].filter(Boolean).join(' ');
}

export function createOpsRouter({ ops = config.ops, limiter = createLoginLimiter({ maxPerAccount: 10, maxPerIp: 20 }) } = {}) {
  const router = express.Router();
  const enabled = Boolean(ops.user && ops.password);

  router.use('/ops', function opsGuard(req, res, next) {
    if (!enabled) return next(new NotFoundError('Page not found'));
    res.setHeader('Cache-Control', 'no-store');
    // Basic auth has no lockout of its own: the same failure limiter as logins.
    const wait = limiter.retryAfter(req, 'ops');
    if (wait > 0) return next(new TooManyRequestsError(wait, `Too many failed attempts. Try again in ${minutesText(wait)}`));
    next();
  }, basicAuth({
    // safeCompare runs in constant time, so response timing doesn't leak how
    // much of the password was right. Both checks always run (& not &&).
    authorizer: function checkCredentials(user, password) {
      return Boolean(basicAuth.safeCompare(user, ops.user) & basicAuth.safeCompare(password, ops.password));
    },
    challenge: true,
    realm: 'TaskSync ops',
    unauthorizedResponse: function countFailure(req) {
      if (req.get('authorization')) limiter.failed(req, 'ops');
      return { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } };
    }
  }), function resetFailures(req, res, next) {
    limiter.succeeded(req, 'ops');
    next();
  });

  router.get('/ops', async function opsStatus(req, res) {
    const db = databaseState();
    let counts = null;
    if (db === 'up') {
      const [users, workspaces, boards, cards, overdue] = await Promise.all([
        User.estimatedDocumentCount(), Workspace.estimatedDocumentCount(), Board.estimatedDocumentCount(), Card.estimatedDocumentCount(),
        Card.countDocuments({ done: false, dueDate: { $lt: new Date() } })
      ]);
      counts = { users, workspaces, boards, cards, overdueOpenCards: overdue };
    }
    const memory = process.memoryUsage();
    res.json({
      environment: config.env,
      nodeVersion: process.version,
      uptime: formatUptime(Math.round(process.uptime())),
      database: db,
      memoryMb: Math.round(memory.rss / 1024 / 1024),
      sockets: socketStats(),
      reminders: { enabled: config.reminders.enabled, intervalMinutes: config.reminders.intervalMinutes, ...jobStatus },
      counts
    });
  });

  return router;
}
