import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/test-server.js';
import { createClient as createHttpClient } from '../helpers/http-client.js';
import { seed, DEMO } from '../../scripts/seed.js';

describe('seed script', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });

  it('creates demo data the demo logins can use, with overdue work for the urgent view', async function seeded() {
    const counts = await seed();
    assert.deepEqual(counts, { users: 3, workspaces: 1, boards: 2, cards: 14, comments: 4 });
    const client = createHttpClient(server.baseUrl);
    const login = await client.post('/api/auth/login', { json: { email: DEMO.member.email, password: DEMO.member.password } });
    assert.equal(login.status, 200);
    const urgent = await client.get('/api/me/urgent', { token: login.body.accessToken });
    assert.ok(urgent.body.meta.overdue >= 2);
    assert.equal(urgent.body.cards[0].overdue, true);
    const viewer = await client.post('/api/auth/login', { json: { email: DEMO.viewer.email, password: DEMO.viewer.password } });
    const workspaces = await client.get('/api/workspaces', { token: viewer.body.accessToken });
    assert.equal(workspaces.body.workspaces[0].myRole, 'viewer');
  });
});
