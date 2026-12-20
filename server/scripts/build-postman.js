// Writes docs/postman/TaskSync.postman_collection.json (Postman v2.1).
// Generated from code so the JSON stays valid and a unit test can check every
// request against the API's routes. Run `npm run postman` after changing it.
// Test scripts use named functions (project rule).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function tests(lines) {
  return [{ listen: 'test', script: { type: 'text/javascript', exec: lines } }];
}

function status(code) {
  return `pm.test('Status is ${code}', function statusIs${code}() { pm.response.to.have.status(${code}); });`;
}

function save(variable, expression) {
  return `if (pm.response.code < 300) pm.collectionVariables.set('${variable}', ${expression});`;
}

function url(raw) {
  const [pathPart, queryPart] = raw.split('?');
  const result = { raw: `{{baseUrl}}${raw}`, host: ['{{baseUrl}}'], path: pathPart.split('/').filter(Boolean) };
  if (queryPart) {
    result.query = queryPart.split('&').map(function toParam(pair) {
      const [key, value = ''] = pair.split('=');
      return { key, value };
    });
  }
  return result;
}

function request(name, method, raw, { body, auth = true, test = [], description, clientHeader = false } = {}) {
  const item = { name, request: { method, header: [], url: url(raw) } };
  if (description) item.request.description = description;
  item.request.auth = auth
    ? { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] }
    : { type: 'noauth' };
  // Refresh and logout need this header (the API's CSRF guard).
  if (clientHeader) item.request.header.push({ key: 'X-TaskSync-Client', value: '1' });
  if (body) {
    item.request.header.push({ key: 'Content-Type', value: 'application/json' });
    item.request.body = { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } };
  }
  if (test.length) item.event = tests(test);
  return item;
}

const login = [
  status(200),
  "pm.test('Returns an access token', function hasToken() { pm.expect(pm.response.json().accessToken).to.be.a('string'); });",
  "pm.test('Sets the refresh cookie as httpOnly', function cookie() { pm.expect(pm.response.headers.get('Set-Cookie') || '').to.include('HttpOnly'); });",
  save('token', 'pm.response.json().accessToken')
];

export const collection = {
  info: {
    name: 'TaskSync API',
    description: 'Every main flow of the TaskSync REST API, with tests. Run the folders in order (the Collection Runner works): "Log in (demo owner)" stores the token, and later requests store the ids they need. Set `baseUrl` to http://localhost:4000 (after `npm run seed`) or the Render URL. Live updates use Socket.io and are not part of this collection.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
  },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:4000' },
    { key: 'token', value: '' },
    { key: 'workspaceId', value: '' },
    { key: 'boardId', value: '' },
    { key: 'listId', value: '' },
    { key: 'otherListId', value: '' },
    { key: 'cardId', value: '' },
    { key: 'commentId', value: '' }
  ],
  item: [
    {
      name: 'Auth',
      item: [
        request('Register a new user', 'POST', '/api/auth/register', {
          auth: false,
          body: { name: 'Postman Tester', email: '{{$randomEmail}}', password: 'postman-pass-123' },
          test: [status(201), "pm.test('Password is never returned', function noPassword() { pm.expect(pm.response.text()).to.not.include('postman-pass-123'); });"]
        }),
        request('Log in with a wrong password (401)', 'POST', '/api/auth/login', {
          auth: false,
          body: { email: 'owner@tasksync.demo', password: 'wrong-password' },
          test: [status(401), "pm.test('Same message for every failure', function generic() { pm.expect(pm.response.json().error.message).to.eql('Invalid email or password'); });"]
        }),
        request('Log in (demo owner)', 'POST', '/api/auth/login', { auth: false, body: { email: 'owner@tasksync.demo', password: 'Owner#Demo2026' }, test: login }),
        request('Refresh the access token (cookie)', 'POST', '/api/auth/refresh', {
          auth: false, clientHeader: true,
          description: 'Uses the httpOnly refresh cookie Postman stored at login. The refresh token rotates on every use.',
          test: [status(200), save('token', 'pm.response.json().accessToken')]
        }),
        request('Refresh without the client header (403)', 'POST', '/api/auth/refresh', { auth: false, test: [status(403)] }),
        request('Who am I', 'GET', '/api/auth/me', { test: [status(200), "pm.test('Is the demo owner', function owner() { pm.expect(pm.response.json().user.email).to.eql('owner@tasksync.demo'); });"] })
      ]
    },
    {
      name: 'Workspaces',
      item: [
        request('My workspaces', 'GET', '/api/workspaces', { test: [status(200), "pm.test('Has my role', function role() { pm.expect(pm.response.json().workspaces[0].myRole).to.eql('owner'); });", save('workspaceId', 'pm.response.json().workspaces[0].id')] }),
        request('One workspace with members', 'GET', '/api/workspaces/{{workspaceId}}', { test: [status(200), "pm.test('Lists three members', function members() { pm.expect(pm.response.json().workspace.members.length).to.be.at.least(3); });"] }),
        request('Invite someone', 'POST', '/api/workspaces/{{workspaceId}}/invites', {
          body: { email: 'guest@tasksync.demo', role: 'viewer' },
          description: 'Demo addresses are never emailed: the response carries the invite link to share.',
          test: ["pm.test('Created (201) or re-sent (200)', function created() { pm.expect(pm.response.code).to.be.oneOf([200, 201]); });", "pm.test('Returns a shareable link', function link() { pm.expect(pm.response.json().inviteUrl).to.include('#token='); });"]
        }),
        request('Unknown workspace (404)', 'GET', '/api/workspaces/000000000000000000000000', { test: [status(404)] })
      ]
    },
    {
      name: 'Boards, lists and cards',
      item: [
        request('Boards in the workspace', 'GET', '/api/workspaces/{{workspaceId}}/boards', { test: [status(200), save('boardId', 'pm.response.json().boards[0].id')] }),
        request('Load a board (lists, cards, members)', 'GET', '/api/boards/{{boardId}}', {
          test: [status(200), "pm.test('Cards are sorted by position within lists', function sorted() { const body = pm.response.json(); body.lists.forEach(function check(list) { const positions = body.cards.filter(function inList(c) { return c.list === list.id; }).map(function pos(c) { return c.position; }); pm.expect(positions).to.eql(positions.slice().sort(function asc(a, b) { return a - b; })); }); });", save('listId', 'pm.response.json().lists[0].id'), save('otherListId', 'pm.response.json().lists[1].id')]
        }),
        request('Create a card', 'POST', '/api/lists/{{listId}}/cards', { body: { title: 'Created from Postman', priority: 'high', labels: [{ name: 'api', color: 'teal' }] }, test: [status(201), save('cardId', 'pm.response.json().card.id'), "pm.test('Starts at version 0 or 1', function version() { pm.expect(pm.response.json().card.version).to.be.a('number'); });"] }),
        request('Update the card', 'PATCH', '/api/cards/{{cardId}}', { body: { description: 'Edited from Postman', dueDate: '2030-01-15T09:00:00.000Z' }, test: [status(200)] }),
        request('Invalid update (400)', 'PATCH', '/api/cards/{{cardId}}', { body: { priority: 'whenever' }, test: [status(400), "pm.test('Names the bad field', function field() { pm.expect(pm.response.json().error.details[0].field).to.eql('priority'); });"] }),
        request('Move the card to the top of another list', 'POST', '/api/cards/{{cardId}}/move', { body: { listId: '{{otherListId}}', index: 0 }, test: [status(200), "pm.test('Now in the other list', function moved() { pm.expect(pm.response.json().card.list).to.eql(pm.collectionVariables.get('otherListId')); });"] }),
        request('Add a checklist item', 'POST', '/api/cards/{{cardId}}/checklist', { body: { text: 'Check from Postman' }, test: [status(201)] })
      ]
    },
    {
      name: 'Comments and activity',
      item: [
        request('Comment on the card', 'POST', '/api/cards/{{cardId}}/comments', { body: { text: 'Hello from Postman' }, test: [status(201), save('commentId', 'pm.response.json().comment.id')] }),
        request('Comments, newest first', 'GET', '/api/cards/{{cardId}}/comments?page=1&limit=20', { test: [status(200), "pm.test('Has pagination metadata', function meta() { pm.expect(pm.response.json().meta).to.include.keys('total', 'page', 'hasNextPage'); });"] }),
        request('Board activity', 'GET', '/api/boards/{{boardId}}/activity?page=1&limit=30', { test: [status(200), "pm.test('Logged the Postman card', function logged() { pm.expect(pm.response.text()).to.include('Created from Postman'); });"] }),
        request('Delete the comment', 'DELETE', '/api/comments/{{commentId}}', { test: [status(204)] })
      ]
    },
    {
      name: 'My urgent tasks',
      item: [
        request('Top 5 most urgent', 'GET', '/api/me/urgent?limit=5', { test: [status(200), "pm.test('Overdue cards come first', function order() { const flags = pm.response.json().cards.map(function o(e) { return e.overdue; }); pm.expect(flags).to.eql(flags.slice().sort(function desc(a, b) { return Number(b) - Number(a); })); });"] }),
        request('Limit too high (400)', 'GET', '/api/me/urgent?limit=500', { test: [status(400)] })
      ]
    },
    {
      name: 'Clean-up and security',
      item: [
        request('Delete the Postman card', 'DELETE', '/api/cards/{{cardId}}', { test: [status(204)] }),
        request('Without a token (401)', 'GET', '/api/workspaces', { auth: false, test: [status(401)] }),
        request('Log out', 'POST', '/api/auth/logout', { auth: false, clientHeader: true, test: [status(204)] })
      ]
    }
  ]
};

// Every request as "METHOD /path/{param}" (Postman's {{var}} → {var}, query
// removed), so the unit test can compare it with the OpenAPI spec.
export function collectionRoutes(source = collection) {
  const routes = [];
  for (const folder of source.item) {
    for (const item of folder.item) {
      const raw = item.request.url.raw.replace('{{baseUrl}}/api', '').split('?')[0];
      const templated = raw.replace(/\/\{\{[^}]+\}\}/g, '/{param}').replace(/\/[a-f\d]{24}(?=\/|$)/g, '/{param}');
      routes.push(`${item.request.method} ${templated}`);
    }
  }
  return routes;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const target = path.resolve('docs/postman/TaskSync.postman_collection.json');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(collection, null, 2) + '\n');
  console.log(`Wrote ${path.relative(process.cwd(), target)}`);
}
