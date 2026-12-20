import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildCsp } from '../csp.js';

describe('render.yaml', function suite() {
  const yaml = fs.readFileSync(new URL('../../render.yaml', import.meta.url), 'utf8');
  const socketUrl = yaml.match(/key: VITE_SOCKET_URL\s+value: (\S+)/)[1];

  it('serves the same CSP as local preview, allowing the API the socket uses', function sameCsp() {
    const csp = yaml.match(/name: Content-Security-Policy\s+value: "([^"]+)"/)[1];
    assert.equal(csp, buildCsp(socketUrl));
  });

  it('rewrites /api to the same API the socket connects to', function sameApi() {
    assert.match(yaml, new RegExp(`destination: ${socketUrl.replace(/[.]/g, '\\.')}/api/\\*`));
  });
});
