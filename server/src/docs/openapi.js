// The OpenAPI 3 spec for Swagger UI, written by hand (swagger-jsdoc isn't a
// course tool). A test compares it with the routes Express really has, so a
// new route without docs (or docs for a removed route) fails the build.
import config from '../config/index.js';
import { ROLES } from '../lib/permissions.js';
import { PRIORITIES, LABEL_COLORS, BOARD_COLORS, LIMITS } from '../lib/card-fields.js';

const id = { type: 'string', pattern: '^[a-f0-9]{24}$', example: '6767a1f2c3d4e5f601234567' };
const date = { type: 'string', format: 'date-time' };

function ref(name) {
  return { $ref: `#/components/schemas/${name}` };
}

function json(schema) {
  return { content: { 'application/json': { schema } } };
}

function pathParam(name, description) {
  return { name, in: 'path', required: true, schema: id, description };
}

const P = {
  workspaceId: pathParam('workspaceId', 'Workspace id'),
  userId: pathParam('userId', 'User id'),
  inviteId: pathParam('inviteId', 'Invite id'),
  boardId: pathParam('boardId', 'Board id'),
  listId: pathParam('listId', 'List id'),
  cardId: pathParam('cardId', 'Card id'),
  itemId: pathParam('itemId', 'Checklist item id'),
  commentId: pathParam('commentId', 'Comment id'),
  attachmentId: pathParam('attachmentId', 'Attachment id'),
  page: { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 1000, default: 1 } },
  limit: { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
  clientHeader: { name: 'X-TaskSync-Client', in: 'header', required: true, schema: { type: 'string', enum: ['1'] }, description: 'CSRF guard: required on the routes that read the refresh cookie' }
};

const ERRORS = {
  400: 'Validation failed (details list each field)',
  401: 'Not logged in, or the access token expired (code TOKEN_EXPIRED: refresh and retry)',
  403: 'A member whose role does not allow this',
  404: 'Not found, or not a member of the workspace (existence is not revealed)',
  409: 'Conflict with the current state',
  413: 'Upload too large',
  415: 'File type not allowed',
  429: 'Too many failed attempts (see Retry-After)'
};

// op(tag, summary, options): one operation with the usual responses.
function op(tag, summary, { auth = true, params = [], body, ok = 200, okSchema, errors = [], description } = {}) {
  const responses = {};
  responses[ok] = ok === 204 ? { description: 'Done (no content)' } : { description: 'OK', ...(okSchema ? json(okSchema) : {}) };
  const codes = new Set(errors);
  if (auth) codes.add(401);
  if (body) codes.add(400);
  for (const code of [...codes].sort()) responses[code] = { description: ERRORS[code], ...json(ref('Error')) };
  const operation = { tags: [tag], summary, parameters: params, responses };
  if (description) operation.description = description;
  if (!auth) operation.security = [];
  if (body) operation.requestBody = { required: true, ...json(body) };
  return operation;
}

function obj(properties, required = []) {
  return { type: 'object', properties, required };
}

const schemas = {
  Error: obj({ error: obj({ code: { type: 'string', example: 'FORBIDDEN' }, message: { type: 'string' }, details: {}, requestId: { type: 'string' } }, ['code', 'message']) }),
  User: obj({ id, name: { type: 'string' }, email: { type: 'string', format: 'email' } }),
  Session: obj({ user: ref('User'), accessToken: { type: 'string', description: 'JWT, 15 minutes; send as Authorization: Bearer' }, expiresIn: { type: 'integer', example: 900 } }),
  Member: obj({ user: ref('User'), role: { type: 'string', enum: ROLES }, joinedAt: date }),
  Workspace: obj({
    id, name: { type: 'string' }, description: { type: 'string' }, createdBy: id, createdAt: date, updatedAt: date,
    myRole: { type: 'string', enum: ROLES }, permissions: { type: 'array', items: { type: 'string' } },
    members: { type: 'array', items: ref('Member') }, memberCount: { type: 'integer' }
  }),
  Invite: obj({
    id, email: { type: 'string' }, role: { type: 'string', enum: ROLES }, expiresAt: date, createdAt: date,
    workspace: obj({ id, name: { type: 'string' } }), invitedBy: obj({ id, name: { type: 'string' } })
  }),
  Board: obj({ id, workspace: id, title: { type: 'string' }, description: { type: 'string' }, color: { type: 'string', enum: BOARD_COLORS }, version: { type: 'integer' }, createdBy: id, createdAt: date, updatedAt: date, cardCount: { type: 'integer' }, openCardCount: { type: 'integer' } }),
  List: obj({ id, board: id, workspace: id, title: { type: 'string' }, position: { type: 'number' }, version: { type: 'integer' } }),
  Label: obj({ name: { type: 'string', maxLength: LIMITS.labelName }, color: { type: 'string', enum: LABEL_COLORS } }, ['color']),
  ChecklistItem: obj({ id: { type: 'string' }, text: { type: 'string' }, done: { type: 'boolean' } }),
  Attachment: obj({ id: { type: 'string' }, fileId: id, filename: { type: 'string' }, contentType: { type: 'string' }, size: { type: 'integer' }, uploadedBy: id, uploadedAt: date }),
  Card: obj({
    id, board: id, workspace: id, list: id, position: { type: 'number' }, title: { type: 'string' }, description: { type: 'string' },
    assignees: { type: 'array', items: id }, labels: { type: 'array', items: ref('Label') }, dueDate: { ...date, nullable: true },
    priority: { type: 'string', enum: PRIORITIES }, done: { type: 'boolean' }, doneAt: { ...date, nullable: true },
    checklist: { type: 'array', items: ref('ChecklistItem') }, attachments: { type: 'array', items: ref('Attachment') },
    commentCount: { type: 'integer' }, version: { type: 'integer', description: 'Bumped on every change; clients drop older socket events' },
    createdBy: id, createdAt: date, updatedAt: date
  }),
  Reordered: { type: 'array', nullable: true, description: 'Set when the list was renumbered: new position of every sibling', items: obj({ id, position: { type: 'number' } }) },
  CardFields: obj({
    title: { type: 'string', maxLength: LIMITS.titleMax }, description: { type: 'string', maxLength: LIMITS.descriptionMax },
    dueDate: { ...date, nullable: true }, priority: { type: 'string', enum: PRIORITIES }, done: { type: 'boolean' },
    assignees: { type: 'array', maxItems: LIMITS.assignees, items: id, description: 'Owners and members only' },
    labels: { type: 'array', maxItems: LIMITS.labels, items: ref('Label') }
  }),
  Comment: obj({ id, card: id, board: id, author: ref('User'), text: { type: 'string' }, editedAt: { ...date, nullable: true }, createdAt: date }),
  Activity: obj({ id, board: id, actor: id, actorName: { type: 'string' }, type: { type: 'string', example: 'card.moved' }, card: { ...id, nullable: true }, list: { ...id, nullable: true }, summary: { type: 'string' }, data: { type: 'object' }, createdAt: date }),
  PageMeta: obj({ page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, totalPages: { type: 'integer' }, hasNextPage: { type: 'boolean' }, hasPrevPage: { type: 'boolean' } }),
  UrgentCard: obj({ card: ref('Card'), board: obj({ id, title: { type: 'string' } }), overdue: { type: 'boolean' }, rank: { type: 'integer' } })
};

const workspaceBody = obj({ name: { type: 'string', minLength: 2, maxLength: 60 }, description: { type: 'string', maxLength: 300 } });
const token = obj({ token: { type: 'string', description: 'From the invite link: /invite#token=…' } }, ['token']);
const index = { type: 'integer', minimum: 0, description: 'Target position in the list, 0 = first' };

const paths = {
  '/auth/register': { post: op('Auth', 'Create an account', { auth: false, ok: 201, okSchema: ref('Session'), errors: [409], body: obj({ name: { type: 'string' }, email: { type: 'string' }, password: { type: 'string', minLength: 8 } }, ['name', 'email', 'password']), description: 'Sets the httpOnly refresh cookie (path /api/auth).' }) },
  '/auth/login': { post: op('Auth', 'Log in', { auth: false, okSchema: ref('Session'), errors: [429], body: obj({ email: { type: 'string' }, password: { type: 'string' } }, ['email', 'password']), description: '5 failures per IP and email lock that pair for 15 minutes.' }) },
  '/auth/refresh': { post: op('Auth', 'Get a new access token with the refresh cookie (rotates the cookie)', { auth: false, params: [P.clientHeader], okSchema: ref('Session'), errors: [403], description: 'A refresh token used twice revokes every token from that login (theft detection).' }) },
  '/auth/logout': { post: op('Auth', 'Log out (revokes the refresh cookie)', { auth: false, params: [P.clientHeader], ok: 204, errors: [403] }) },
  '/auth/logout-all': { post: op('Auth', 'Log out on every device', { params: [P.clientHeader], ok: 204, errors: [403] }) },
  '/auth/me': { get: op('Auth', 'The logged-in user', { okSchema: obj({ user: ref('User') }), errors: [404] }) },

  '/': { get: op('Meta', 'API name and docs link', { auth: false, okSchema: obj({ name: { type: 'string' }, version: { type: 'string' }, docs: { type: 'string' } }) }) },

  '/workspaces': {
    get: op('Workspaces', 'My workspaces (with my role and permissions)', { okSchema: obj({ workspaces: { type: 'array', items: ref('Workspace') } }) }),
    post: op('Workspaces', 'Create a workspace (you become its owner)', { ok: 201, okSchema: obj({ workspace: ref('Workspace') }), body: workspaceBody })
  },
  '/workspaces/{workspaceId}': {
    get: op('Workspaces', 'One workspace with its members', { params: [P.workspaceId], okSchema: obj({ workspace: ref('Workspace') }), errors: [404] }),
    patch: op('Workspaces', 'Rename or describe (owner)', { params: [P.workspaceId], okSchema: obj({ workspace: ref('Workspace') }), body: workspaceBody, errors: [403, 404] }),
    delete: op('Workspaces', 'Delete with all boards, cards and files (owner)', { params: [P.workspaceId], ok: 204, errors: [403, 404] })
  },
  '/workspaces/{workspaceId}/members/{userId}': {
    patch: op('Members', 'Change a member\'s role (owner)', { params: [P.workspaceId, P.userId], okSchema: obj({ workspace: ref('Workspace') }), body: obj({ role: { type: 'string', enum: ROLES } }, ['role']), errors: [403, 404, 409], description: 'The last owner cannot be demoted (409).' }),
    delete: op('Members', 'Remove a member (owner), or leave (yourself)', { params: [P.workspaceId, P.userId], ok: 204, errors: [403, 404, 409] })
  },
  '/workspaces/{workspaceId}/invites': {
    get: op('Invites', 'Pending invites (owner)', { params: [P.workspaceId], okSchema: obj({ invites: { type: 'array', items: ref('Invite') } }), errors: [403, 404] }),
    post: op('Invites', 'Invite by email with a role (owner)', { params: [P.workspaceId], ok: 201, okSchema: obj({ invite: ref('Invite'), inviteUrl: { type: 'string' }, emailed: { type: 'boolean' } }), body: obj({ email: { type: 'string' }, role: { type: 'string', enum: ROLES } }, ['email', 'role']), errors: [403, 404, 409], description: 'Re-inviting the same address replaces the old link.' })
  },
  '/workspaces/{workspaceId}/invites/{inviteId}': { delete: op('Invites', 'Revoke an invite (owner)', { params: [P.workspaceId, P.inviteId], ok: 204, errors: [403, 404] }) },
  '/invites/mine': { get: op('Invites', 'Invites waiting for my email address', { okSchema: obj({ invites: { type: 'array', items: ref('Invite') } }) }) },
  '/invites/preview': { post: op('Invites', 'What an invite link is for (public)', { auth: false, body: token, okSchema: obj({ invite: ref('Invite'), accountExists: { type: 'boolean' } }), errors: [404] }) },
  '/invites/accept': { post: op('Invites', 'Accept with the link\'s token (must be logged in with the invited address)', { body: token, okSchema: obj({ workspace: obj({ id, name: { type: 'string' } }) }), errors: [403, 404] }) },
  '/invites/{inviteId}/accept': { post: op('Invites', 'Accept one of my invites', { params: [P.inviteId], okSchema: obj({ workspace: obj({ id, name: { type: 'string' } }) }), errors: [404] }) },
  '/invites/{inviteId}/decline': { post: op('Invites', 'Decline one of my invites', { params: [P.inviteId], ok: 204, errors: [404] }) },

  '/workspaces/{workspaceId}/boards': {
    get: op('Boards', 'Boards in a workspace, with card counts', { params: [P.workspaceId], okSchema: obj({ boards: { type: 'array', items: ref('Board') } }), errors: [404] }),
    post: op('Boards', 'Create a board (member or owner)', { params: [P.workspaceId], ok: 201, okSchema: obj({ board: ref('Board') }), body: obj({ title: { type: 'string' }, description: { type: 'string' }, color: { type: 'string', enum: BOARD_COLORS }, defaultLists: { type: 'boolean', default: true } }, ['title']), errors: [403, 404] })
  },
  '/boards/{boardId}': {
    get: op('Boards', 'Everything a board page needs: board, lists, cards, members, my role', { params: [P.boardId], okSchema: obj({ board: ref('Board'), lists: { type: 'array', items: ref('List') }, cards: { type: 'array', items: ref('Card') }, members: { type: 'array', items: ref('Member') }, myRole: { type: 'string' }, permissions: { type: 'array', items: { type: 'string' } } }), errors: [404] }),
    patch: op('Boards', 'Update title, description or colour', { params: [P.boardId], okSchema: obj({ board: ref('Board') }), body: obj({ title: { type: 'string' }, description: { type: 'string' }, color: { type: 'string', enum: BOARD_COLORS } }), errors: [403, 404] }),
    delete: op('Boards', 'Delete with its lists, cards, comments and files (owner)', { params: [P.boardId], ok: 204, errors: [403, 404] })
  },
  '/boards/{boardId}/lists': { post: op('Lists', 'Add a list (at the end, or at index)', { params: [P.boardId], ok: 201, okSchema: obj({ list: ref('List'), reordered: ref('Reordered') }), body: obj({ title: { type: 'string' }, index }, ['title']), errors: [403, 404, 409] }) },
  '/lists/{listId}': {
    patch: op('Lists', 'Rename a list', { params: [P.listId], okSchema: obj({ list: ref('List') }), body: obj({ title: { type: 'string' } }, ['title']), errors: [403, 404] }),
    delete: op('Lists', 'Delete a list and its cards', { params: [P.listId], ok: 204, errors: [403, 404] })
  },
  '/lists/{listId}/move': { post: op('Lists', 'Move a list to an index on its board', { params: [P.listId], okSchema: obj({ list: ref('List'), reordered: ref('Reordered') }), body: obj({ index }, ['index']), errors: [403, 404] }) },
  '/lists/{listId}/cards': { post: op('Cards', 'Add a card to a list', { params: [P.listId], ok: 201, okSchema: obj({ card: ref('Card'), reordered: ref('Reordered') }), body: { allOf: [ref('CardFields'), obj({ index })], required: ['title'] }, errors: [403, 404, 409] }) },
  '/cards/{cardId}': {
    get: op('Cards', 'One card', { params: [P.cardId], okSchema: obj({ card: ref('Card') }), errors: [404] }),
    patch: op('Cards', 'Update any card fields', { params: [P.cardId], okSchema: obj({ card: ref('Card') }), body: ref('CardFields'), errors: [403, 404] }),
    delete: op('Cards', 'Delete a card with its comments and files', { params: [P.cardId], ok: 204, errors: [403, 404] })
  },
  '/cards/{cardId}/checklist': { post: op('Checklist', 'Add a checklist item', { params: [P.cardId], ok: 201, okSchema: obj({ card: ref('Card') }), body: obj({ text: { type: 'string', maxLength: LIMITS.checklistText } }, ['text']), errors: [403, 404, 409] }) },
  '/cards/{cardId}/checklist/{itemId}': {
    patch: op('Checklist', 'Edit or tick an item', { params: [P.cardId, P.itemId], okSchema: obj({ card: ref('Card') }), body: obj({ text: { type: 'string' }, done: { type: 'boolean' } }), errors: [403, 404] }),
    delete: op('Checklist', 'Remove an item', { params: [P.cardId, P.itemId], okSchema: obj({ card: ref('Card') }), errors: [403, 404] })
  },
  '/cards/{cardId}/comments': {
    get: op('Comments', 'A card\'s comments, newest first', { params: [P.cardId, P.page, P.limit], okSchema: obj({ comments: { type: 'array', items: ref('Comment') }, meta: ref('PageMeta') }), errors: [404] }),
    post: op('Comments', 'Comment on a card (member or owner)', { params: [P.cardId], ok: 201, okSchema: obj({ comment: ref('Comment'), commentCount: { type: 'integer' } }), body: obj({ text: { type: 'string', maxLength: LIMITS.commentText } }, ['text']), errors: [403, 404] })
  },
  '/comments/{commentId}': {
    patch: op('Comments', 'Edit your own comment', { params: [P.commentId], okSchema: obj({ comment: ref('Comment') }), body: obj({ text: { type: 'string' } }, ['text']), errors: [403, 404] }),
    delete: op('Comments', 'Delete your own comment (owners: any comment)', { params: [P.commentId], ok: 204, errors: [403, 404] })
  },
  '/cards/{cardId}/attachments': {
    post: {
      ...op('Attachments', 'Attach a file (PDF, PNG, JPEG or plain text, at most 5 MB, 10 per card)', { params: [P.cardId], ok: 201, okSchema: obj({ attachment: ref('Attachment'), card: ref('Card') }), errors: [400, 403, 404, 409, 413, 415], description: 'The type is detected from the file\'s first bytes, not its name.' }),
      requestBody: { required: true, content: { 'multipart/form-data': { schema: obj({ file: { type: 'string', format: 'binary' } }, ['file']) } } }
    }
  },
  '/cards/{cardId}/attachments/{attachmentId}': {
    get: {
      ...op('Attachments', 'Download an attachment', { params: [P.cardId, P.attachmentId], errors: [404] }),
      responses: { 200: { description: 'The file (Content-Disposition: attachment)', content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } }, 401: { description: ERRORS[401] }, 404: { description: ERRORS[404] } }
    },
    delete: op('Attachments', 'Remove an attachment', { params: [P.cardId, P.attachmentId], okSchema: obj({ card: ref('Card') }), errors: [403, 404] })
  },
  '/boards/{boardId}/activity': { get: op('Activity', 'The board\'s activity log, newest first', { params: [P.boardId, P.page, P.limit, { name: 'cardId', in: 'query', schema: id, description: 'Only this card\'s history' }], okSchema: obj({ activity: { type: 'array', items: ref('Activity') }, meta: ref('PageMeta') }), errors: [404] }) },
  '/me/urgent': { get: op('Me', 'My most urgent open cards across all my boards (overdue first, then due date, then priority)', { params: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 } }], okSchema: obj({ cards: { type: 'array', items: ref('UrgentCard') }, meta: obj({ openAssigned: { type: 'integer' }, overdue: { type: 'integer' } }) }), errors: [400], description: 'Ranked with a min-heap that keeps the top k in O(n log k).' }) },
  '/cards/{cardId}/move': { post: op('Cards', 'Move a card to an index, in its list or another list on the same board', { params: [P.cardId], okSchema: obj({ card: ref('Card'), reordered: ref('Reordered') }), body: obj({ listId: id, index }, ['index']), errors: [403, 404, 409], description: 'Usually writes one document (fractional position). If the gap is used up, the list is renumbered and `reordered` lists the new positions.' }) }
};

export function buildOpenApiSpec() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'TaskSync API',
      version: '1.0.0',
      description: 'REST API of TaskSync, a real-time team task board. Changes are made over REST; Socket.io (same server) broadcasts them to everyone on the board.\n\n'
        + '**Try it:** call `POST /auth/login` (demo logins in the README), copy `accessToken`, press **Authorize** and paste it. Tokens last 15 minutes.\n\n'
        + 'Errors always look like `{ "error": { "code", "message", "details?" } }`.'
    },
    servers: [{ url: `${config.appUrl}/api` }],
    tags: ['Auth', 'Workspaces', 'Members', 'Invites', 'Boards', 'Lists', 'Cards', 'Checklist', 'Comments', 'Attachments', 'Activity', 'Me', 'Meta'].map(function tag(name) { return { name }; }),
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas
    },
    security: [{ bearer: [] }],
    paths
  };
}
