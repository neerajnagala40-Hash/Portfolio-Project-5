// The /api router: CORS, no-store, public routes, then authenticate, then the
// resource routers.
import { createMeRouter } from './me-routes.js';
import express from 'express';
import cors from 'cors';
import config from '../config/index.js';
import authenticate from '../middleware/authenticate.js';
import notFound from '../middleware/not-found.js';
import { createLoginLimiter } from '../middleware/login-limiter.js';
import { CLIENT_HEADER } from '../middleware/require-client-header.js';
import { rejectInvalid } from '../validators/common.js';
import { tokenRules } from '../validators/workspace-validators.js';
import * as invites from '../controllers/invites-controller.js';
import { createAuthRouter } from './auth-routes.js';
import { createWorkspaceRouter } from './workspace-routes.js';
import { createBoardRouter } from './board-routes.js';
import { createDetailRouter } from './detail-routes.js';

export function corsOptions() {
  return {
    // Only the React site's address. Requests without an Origin header
    // (Postman, curl, Render's rewrite proxy) aren't browsers: CORS is a
    // browser rule and doesn't apply to them.
    origin: function checkOrigin(origin, callback) {
      callback(null, !origin || config.corsOrigins.includes(origin));
    },
    // Needed only for the cookie fallback (COOKIE_SAMESITE=none, cross-site).
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type', CLIENT_HEADER, 'X-Socket-Id'],
    exposedHeaders: ['Retry-After', 'X-Request-Id', 'Content-Disposition'],
    maxAge: 600
  };
}

export function createApiRouter({ loginLimiter = createLoginLimiter() } = {}) {
  const router = express.Router();
  router.use(cors(corsOptions()));
  router.use(function noStore(req, res, next) {
    // Responses are personal (boards, members): never cached by proxies.
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/', function apiIndex(req, res) {
    res.json({ name: 'TaskSync API', version: '1.0.0', docs: '/api-docs' });
  });
  // Mounts are recorded so docs/list-routes.js can list every route.
  router.mounts = [];
  function mount(prefix, subRouter) {
    router.mounts.push({ prefix, router: subRouter });
    if (prefix) router.use(prefix, subRouter);
    else router.use(subRouter);
  }

  mount('/auth', createAuthRouter({ loginLimiter }));
  // Public: the invite page shows who invited you before you have an account.
  router.post('/invites/preview', tokenRules, rejectInvalid, invites.preview);

  router.use(authenticate);
  mount('', createWorkspaceRouter());
  mount('', createBoardRouter());
  mount('', createDetailRouter());
  mount('', createMeRouter());

  router.use(notFound);
  return router;
}
