# TaskSync: Real-time Team Task Board (MERN) — Specification

Part A is the owner's original brief, word for word. Part B lists the changes and details proposed in planning (2026-12-20). **Where A and B differ, B wins.** The 4 planning questions were answered on 2026-12-20 (§1); everything else in Part B is Claude's recommendation, adopted unless the owner objects.

---

## Part A: Original brief (owner)

# Project 5 — TaskSync: Real-time Team Task Board (MERN)

**Complexity:** ★★★★☆ Very hard (full-stack, real-time sync, roles, background jobs)
**Goal:** First complete full-stack app — React frontend talking to my own API with live collaboration.
**Estimated time:** 5 weeks
**Resume:** ✅ Yes

## Tech stack (course only)
- **Frontend:** React 19, Vite, React Router, Redux Toolkit, react-redux, custom Redux middleware (socket sync), Axios, styled-components, hooks incl. useMemo/useCallback/React.memo/lazy
- **Backend:** Node, Express (REST, MVC folder structure), Mongoose, MongoDB Atlas, jsonwebtoken, bcrypt, express-validator, Multer, Nodemailer, Winston, Swagger, cors, dotenv
- **Real-time:** Socket.io (server + client)
- **Testing:** node:test, Postman
- **Deploy:** Render (frontend static site + backend web service)

**Not used (and why):** no Redis adapter for Socket.io (single server is enough for this scale — noted as the scaling path); no Firebase (own backend shows more skill); no GraphQL.

## Features
1. **Auth** — register/login with JWT; protected routes on both sides
2. **Workspaces** — create, invite members by email; roles: owner / member / viewer (permission middleware)
3. **Boards → Lists → Cards** — CRUD, reorder lists and cards
4. **Cards** — title, description, assignees, labels, due date, priority, checklist, comments, file attachments (Multer)
5. **Real-time** (Socket.io rooms per board):
   - card created / moved / updated appears instantly for everyone
   - online presence: who is viewing the board
   - live comments
6. **Activity log** — every change recorded and shown per board
7. **"My urgent tasks"** — priority view across all boards
8. **Overdue reminders** — background job in Node emails assignees of overdue cards (Nodemailer)

## Data models
User · Workspace (members with roles) · Board (workspace ref) · List (board ref, position) · Card (list ref, position, assignees refs, due date, priority) · Comment · Activity

## Architecture
- Backend: `models/ controllers/ routes/ middleware/ (auth, roles, errors) sockets/ jobs/`
- Frontend: feature slices (auth, boards, cards), socket middleware that dispatches Redux actions from socket events
- Explain in guide: REST for commands + Socket.io for broadcasting changes

## DSA used
| Feature | DSA | Why |
|---|---|---|
| "My urgent tasks" | **Min-heap / priority queue** keyed by due date + priority | Get the most urgent next in O(log n) |
| Card ordering | Fractional position numbers + **sorting** | Reorder without rewriting every card |
| Role checks | **Hashing** (Map of userId → role) | O(1) permission lookup |

## Build phases
1. Backend setup, auth, workspace + roles
2. Boards / lists / cards REST API + validation + Swagger
3. Frontend: routing, auth, Redux slices, board UI
4. Drag-free reorder (move buttons / position editing), comments, attachments
5. Socket.io rooms, presence, Redux socket middleware
6. Activity log, priority queue view, overdue-email job
7. Tests, deploy both apps, README, Interview Guide

## Done when
- Two browsers on the same board see each other's changes live
- Viewers cannot edit (enforced on the server, not just the UI)
- Live on Render; README and INTERVIEW_GUIDE.md complete

---

## Part B: Changes and details (planning, 2026-12-20)

### 1. Planning questions for the owner
| # | Question | Claude's recommendation | Answer |
|---|---|---|---|
| B-Q1 | Phases: 8 build phases, or the brief's 7? | **8** (+ Phase 0 planning): the brief's single frontend phase is too big to test and commit as one step. See §4 | ✅ 8 (owner, 2026-12-20) |
| B-Q2 | Add the course skills the brief leaves out (§3)? | **Yes**, per the owner's Project 4 rule "apply the course fully" | ✅ Yes (owner, 2026-12-20) |
| B-Q3 | Attachments in GridFS; overdue job as a "catch-up" timer; one repo with two apps? | **Yes** to all three (details B5, B10, B1) | ✅ Yes to all three (owner, 2026-12-20) |
| B-Q4 | Fix 3 lines in Project 4's docs that say "Project 5 adds HireHub's React front end" (TaskSync is a separate app)? | **Yes**, in Project 4's folder, one small commit and push | ✅ Fix and commit locally, **don't push** (owner, 2026-12-20) |

### 2. Proposed details (Claude, delegated as in Projects 1–4)
| # | Topic | Proposal |
|---|---|---|
| B1 | Repo | One public repo `Portfolio-Project-5`: `server/` and `client/`, each with its own `package.json`; root README, INTERVIEW_GUIDE, PROGRESS, TESTING; one `render.yaml` for both services |
| B2 | Auth from a different address | The React site and API are on different `onrender.com` addresses. Short-lived **access JWT** (15 min) kept in memory (Redux) + **refresh token** in an httpOnly, Secure cookie scoped to `/api/auth` (cookie-parser), rotated on use and revocable. Keeps tokens out of localStorage (XSS). Axios interceptor refreshes once on 401. Fallback if cross-site cookies prove unreliable: decided and documented in Phase 1 |
| B3 | Roles | `owner` (everything, incl. members and deleting the workspace), `member` (create/edit/move/comment), `viewer` (read + presence only). A pure `can(role, action)` table plus a per-request `Map(userId → role)`; the middleware answers 403 for a known member without the right, 404 for a non-member (doesn't reveal the workspace exists). The last owner can't leave or be demoted |
| B4 | Invites | Owner invites by email + role → an invite with a random token (stored hashed) and 7-day expiry → email link to the client → register or log in → accept. Existing users also see pending invites in the app. Re-inviting replaces the old token |
| B5 | Attachments | Multer memory storage → **GridFS** (as in P4). Limits: 5 MB per file, 10 files per card; allow-list of types checked by magic bytes (PDF, PNG, JPEG, plain text); downloads stream with `Content-Disposition: attachment` and the member check |
| B6 | Positions | Fractional `position` numbers: moving between A and B sets `(A+B)/2`; to the end `last + 1024`. When the gap gets too small (floating-point limit) the list's positions are renumbered in one bulk write. Pure function, fully unit-tested; sorting by position on read |
| B7 | Reorder UI | No drag-and-drop library: "Move up / Move down / Move to list…" buttons and a position picker, all keyboard-accessible (also the accessible choice) |
| B8 | Real time | Socket.io rooms `board:<id>`; the socket authenticates with the access JWT in the handshake and re-checks membership on `join`. The server broadcasts **after** the database write succeeds, with the full updated object and a version number. Clients ignore stale versions. Presence: Map of boardId → Map(userId → socket count), so several tabs count once |
| B9 | Redux socket middleware | Custom middleware: opens/closes the socket on login/logout, joins/leaves board rooms on route change, turns server events into slice actions (`cards/upserted`, `presence/updated`…). Optimistic moves with `useOptimistic`; rollback on server error |
| B10 | Overdue job | `jobs/overdue-reminders.js` on Node timers (no scheduler library): runs at start-up and every 15 min while awake; finds cards past due, not done, not yet reminded for this due date (`reminderSentFor`), emails each assignee one digest; idempotent, so missed runs while Render sleeps are caught up on the next wake. Demo-domain addresses never emailed (P4 lesson) |
| B11 | Urgent tasks | Server collects the user's open assigned cards across boards (one query, indexed) → **min-heap** keyed by (overdue first, due date, priority) → top k. Heap is a pure, tested class; O(n log k) |
| B12 | Activity log | Every change emits an event (EventEmitter) → Activity document (who, what, card/list, before/after summary) → broadcast to the board. Paginated per board, newest first |
| B13 | Validation and errors | express-validator on every route (`matchedData` only, no mass assignment); one error shape `{ error: { code, message, details? } }`; Mongoose ids validated before queries (404 not 500) |
| B14 | Security | bcrypt (12), JWT pinned to HS256 with iss/aud, login limiter (own middleware, as P4), CORS allow-list = the client's URL only, CSP on the client (static site headers in `render.yaml`) and the API, `trust proxy` 3 on Render, no secrets logged |
| B15 | Frontend structure | `client/src/features/{auth,workspaces,boards,cards,activity,urgent}` each with slice + components; `app/store.js`, `app/socketMiddleware.js`, `api/http.js` (Axios), `theme/` (styled-components ThemeProvider), routes with `createBrowserRouter`, protected routes, lazy-loaded pages |
| B16 | Testing | Server: `node:test` unit (pure lib) + integration (HTTP against `tasksync-test`, real Socket.io server and **socket.io-client** for two-client tests). Client: `node:test` on reducers, selectors, the socket middleware with a fake socket, and pure helpers. Postman collection generated from the routes. Manual browser checklist in TESTING.md (two browsers live) |
| B17 | Swagger | Hand-written OpenAPI 3 spec at `/api-docs` on the API, with a test that every route is documented (P4 pattern) |
| B18 | Demo data | `npm run seed` (readline confirmation; refuses production; remote needs `--remote` + typing the name, as P4): 3 demo users (owner / member / viewer), one workspace, two boards with lists and cards, some overdue. Demo logins public in README |
| B19 | Deploy | Render web service (`server/`, Singapore, `/healthz`) + Render static site (`client/`, SPA rewrite to `index.html`, security headers). Atlas: same free cluster as P4, **new database `tasksync` and its own least-privilege user**. Brevo: same account and verified sender |
| B20 | Environments | `development` / `test` / `production` in both apps (Vite `.env` files for `VITE_API_URL`); the config module fails fast in production |

### 3. Course skills the brief leaves out (B-Q2)
1. React 19 `useOptimistic` (instant moves and comments), `useActionState` + `useFormStatus` (forms)
2. Context API (theme / current user) and `useReducer` (checklist editor), `useRef` (focus management)
3. Node EventEmitter (one change → activity log, sockets, email)
4. readline confirmation in the seed script
5. express-basic-auth `/ops` status page (uptime, database state, socket count, last job run)
6. `node --inspect` debug script; environments (dev / test / prod)
7. classnames (conditional class names where styled-components props would be overkill)

### 4. Phases (B-Q1 recommendation: 8 + planning)
| Phase | What gets built |
|---|---|
| 0 | Planning (done): course check, differences, decisions, these docs |
| 1 | Server: setup, config, errors, logging, security headers, `/healthz`, tests set-up, User + auth (JWT access + refresh), Workspace + roles Map + permission middleware, invites |
| 2 | Boards / lists / cards REST API, fractional positions, validation, Swagger, tests |
| 3 | Card details: checklist, comments, labels, assignees, due date + priority, attachments (GridFS), activity log (EventEmitter) |
| 4 | Client foundation: Vite, router, auth pages, Redux store + slices, Axios layer with refresh, theme, workspace pages, invites |
| 5 | Board UI: lists and cards, move buttons, card dialog, optimistic updates, accessibility |
| 6 | Real time: socket auth and rooms, presence, live comments and card events, Redux socket middleware, two-client tests |
| 7 | "My urgent tasks" (heap), overdue-email job, `/ops`, seed script, Postman |
| 8 | Quality pass, TESTING.md, README, render.yaml, fresh-clone rehearsal → owner review → push → deploy → live checks → `v1-live` |
