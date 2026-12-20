// Access tokens: short-lived JWTs (15 min) sent as "Authorization: Bearer".
// Stateless, so every request and every socket handshake can be checked
// without a database lookup.
// Refresh tokens: random strings in an httpOnly cookie, stored hashed,
// rotated on every use, revocable (see models/refresh-token.js).
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import config from '../config/index.js';
import { RefreshToken } from '../models/refresh-token.js';
import { createToken, hashToken } from '../lib/secure-token.js';

const ISSUER = 'tasksync';
const AUDIENCE = 'tasksync-api';
const DAY_MS = 24 * 60 * 60 * 1000;

export const REFRESH_COOKIE = 'tasksync_refresh';
// The cookie is only sent to the auth routes, not with every API call or to
// the socket: fewer places where it travels, fewer places it can leak.
export const REFRESH_COOKIE_PATH = '/api/auth';

export function signAccessToken(user) {
  return jwt.sign({ name: user.name }, config.jwt.secret, {
    subject: String(user._id || user.id),
    expiresIn: config.jwt.accessExpiresIn,
    algorithm: 'HS256',
    issuer: ISSUER,
    audience: AUDIENCE
  });
}

export function verifyAccessToken(token) {
  // algorithms is pinned: a token claiming "none" or another algorithm is
  // refused instead of trusted (the classic JWT "alg" attack).
  const payload = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
  if (typeof payload.sub !== 'string') {
    const error = new Error('Token has no subject');
    error.name = 'JsonWebTokenError';
    throw error;
  }
  return payload;
}

export function accessExpiresInSeconds(token) {
  const { exp } = jwt.decode(token);
  return exp - Math.floor(Date.now() / 1000);
}

// A new refresh token; `family` is kept when rotating, new on login.
export async function issueRefreshToken(userId, family = crypto.randomUUID()) {
  const token = createToken();
  const expiresAt = new Date(Date.now() + config.jwt.refreshDays * DAY_MS);
  await RefreshToken.create({ user: userId, tokenHash: hashToken(token), family, expiresAt });
  return { token, expiresAt };
}

// Exchanges a refresh token for a new one. Returns { userId, token, expiresAt },
// or null if the token is unknown, expired or revoked.
export async function rotateRefreshToken(token) {
  if (!token) return null;
  const now = new Date();
  // Marking it used in the same atomic step as finding it: two requests with
  // the same token (two tabs refreshing at once) can't both succeed.
  const row = await RefreshToken.findOneAndUpdate(
    { tokenHash: hashToken(token), usedAt: null, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { returnDocument: 'after' }
  );
  if (!row) {
    // Reuse detection: a token that exists but was already used means a copy
    // is in someone else's hands. Revoke its whole family.
    const reused = await RefreshToken.findOne({ tokenHash: hashToken(token), usedAt: { $ne: null } });
    if (reused) await revokeFamily(reused.family);
    return null;
  }
  const next = await issueRefreshToken(row.user, row.family);
  return { userId: String(row.user), ...next };
}

export async function revokeFamily(family) {
  await RefreshToken.updateMany({ family, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function revokeRefreshToken(token) {
  if (!token) return;
  const row = await RefreshToken.findOne({ tokenHash: hashToken(token) });
  if (row) await revokeFamily(row.family);
}

export async function revokeAllForUser(userId) {
  await RefreshToken.updateMany({ user: userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export function refreshCookieOptions(expiresAt) {
  return {
    // httpOnly: JavaScript (and so an XSS bug) can't read the cookie.
    httpOnly: true,
    secure: config.cookie.secure,
    sameSite: config.cookie.sameSite,
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt
  };
}
