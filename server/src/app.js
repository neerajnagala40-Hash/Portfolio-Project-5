// Builds the Express app. It does not listen: server.js does that, and the
// integration tests call listen(0) on a random port.
import { createOpsRouter } from './routes/ops-routes.js';
import express from 'express';
import cookieParser from 'cookie-parser';
import config from './config/index.js';
import { databaseState } from './config/database.js';
import securityHeaders from './middleware/security-headers.js';
import requestLogger from './middleware/request-logger.js';
import notFound from './middleware/not-found.js';
import errorHandler from './middleware/error-handler.js';
import { createLoginLimiter } from './middleware/login-limiter.js';
import { createApiRouter } from './routes/index.js';
import { createDocsRouter } from './routes/docs-routes.js';

// Options let tests inject a login limiter with a fake clock.
export function createApp({ loginLimiter = createLoginLimiter(), ops } = {}) {
  const app = express();
  app.locals.loginLimiter = loginLimiter;

  // Requests reach the app through proxies (on Render: Cloudflare → Render's
  // load balancer → a local proxy). Trusting exactly that many hops makes
  // req.secure and req.ip correct (Project 4 found this on the live site).
  // Trusting more would let a client fake its IP with its own X-Forwarded-For.
  if (config.trustProxyHops > 0) app.set('trust proxy', config.trustProxyHops);
  app.disable('x-powered-by');

  app.use(securityHeaders);
  app.use(requestLogger);
  // Small limit: no JSON body needs more (files go through Multer).
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/healthz', function healthCheck(req, res) {
    const db = databaseState();
    // 503 when the database is down so Render's health check notices.
    res.status(db === 'up' ? 200 : 503).json({ status: db === 'up' ? 'ok' : 'degraded', database: db, uptimeSeconds: Math.round(process.uptime()) });
  });

  // The API's own address opened in a browser: say what this is and where
  // the app is, instead of a bare 404.
  app.get('/', function apiHome(req, res) {
    res.json({ name: 'TaskSync API', app: config.clientUrl, docs: '/api-docs', health: '/healthz' });
  });

  app.use(createDocsRouter());
  app.use(createOpsRouter(ops ? { ops } : {}));
  const apiRouter = createApiRouter({ loginLimiter });
  // Kept for the docs test, which lists every route.
  app.locals.apiRouter = apiRouter;
  app.use('/api', apiRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
