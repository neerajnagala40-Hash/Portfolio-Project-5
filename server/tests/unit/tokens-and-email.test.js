import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { createToken, hashToken } from '../../src/lib/secure-token.js';
import { signAccessToken, verifyAccessToken } from '../../src/services/tokens.js';
import { escapeHtml, inviteEmail, overdueEmail } from '../../src/lib/email-templates.js';
import { isDemoAddress } from '../../src/services/email.js';
import config from '../../src/config/index.js';

describe('secure tokens', function suite() {
  it('creates 43-character url-safe tokens that differ every time', function random() {
    const a = createToken();
    assert.match(a, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(a, createToken());
  });

  it('hashes deterministically', function hash() {
    assert.equal(hashToken('abc'), hashToken('abc'));
    assert.notEqual(hashToken('abc'), hashToken('abd'));
    assert.equal(hashToken('abc').length, 64);
  });
});

describe('access tokens', function suite() {
  it('round-trips the user id and name', function roundTrip() {
    const token = signAccessToken({ _id: '64b000000000000000000001', name: 'Ann' });
    const payload = verifyAccessToken(token);
    assert.equal(payload.sub, '64b000000000000000000001');
    assert.equal(payload.name, 'Ann');
  });

  it('refuses the "none" algorithm, other secrets and other audiences', function attacks() {
    const unsigned = jwt.sign({ sub: 'x' }, null, { algorithm: 'none' });
    assert.throws(function none() { verifyAccessToken(unsigned); });
    const forged = jwt.sign({}, 'another-secret-another-secret-another', { subject: 'x', issuer: 'tasksync', audience: 'tasksync-api' });
    assert.throws(function wrongSecret() { verifyAccessToken(forged); });
    const otherApp = jwt.sign({}, config.jwt.secret, { subject: 'x', issuer: 'hirehub', audience: 'hirehub-api' });
    assert.throws(function wrongAudience() { verifyAccessToken(otherApp); });
  });

  it('reports expiry with its own error name', function expired() {
    const old = jwt.sign({}, config.jwt.secret, { subject: 'x', issuer: 'tasksync', audience: 'tasksync-api', expiresIn: -10 });
    assert.throws(function check() { verifyAccessToken(old); }, { name: 'TokenExpiredError' });
  });
});

describe('email templates', function suite() {
  it('escapes everything users typed', function escapes() {
    assert.equal(escapeHtml('<b>"Tom & Jerry\'s"</b>'), '&lt;b&gt;&quot;Tom &amp; Jerry&#39;s&quot;&lt;/b&gt;');
    const message = inviteEmail({ inviterName: '<script>', workspaceName: 'A&B', role: 'member', link: 'http://x/invite#token=t', expiresAt: new Date(Date.now() + 7 * 86_400_000) });
    assert.ok(!message.html.includes('<script>'));
    assert.ok(message.html.includes('A&amp;B'));
    assert.ok(message.text.includes('7 days'));
  });

  it('builds one overdue digest for several cards', function digest() {
    const cards = [
      { id: 'c1', title: 'Fix login', boardTitle: 'Web', boardId: 'b1', dueDate: '2026-12-01T00:00:00Z' },
      { id: 'c2', title: 'Write docs', boardTitle: 'Web', boardId: 'b1', dueDate: '2026-12-02T00:00:00Z' }
    ];
    const message = overdueEmail({ userName: 'Ann', cards, appUrl: 'https://app' });
    assert.equal(message.subject, '2 overdue cards on TaskSync');
    assert.ok(message.text.includes('https://app/boards/b1?card=c2'));
    assert.equal(overdueEmail({ userName: 'Ann', cards: [cards[0]], appUrl: 'x' }).subject, 'Overdue on TaskSync: Fix login');
  });

  it('recognises the demo domain, case-insensitively', function demo() {
    assert.ok(isDemoAddress('Owner@TaskSync.Demo'));
    assert.equal(isDemoAddress('owner@example.com'), false);
  });
});
