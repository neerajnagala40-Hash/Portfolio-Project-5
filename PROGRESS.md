# TaskSync: Progress

**Current status:** Phases 1–7 ✅ and the build part of Phase 8 ✅ (2026-12-20). **Next:** the owner reviews and tests locally (TESTING.md §3); then create the public repo `Portfolio-Project-5`, push, deploy both services on Render with Atlas, run the live checks, create `v1-live`.

---

## Phase checklist

| Phase | What | Status | Date |
|---|---|---|---|
| 0 | Planning: course check, differences from P1–4, decisions, docs | ✅ Done | 2026-12-20 |
| 1 | Server setup, config, errors, logging, auth (JWT access + refresh), workspaces, roles, invites | ✅ 52 tests | 2026-12-20 |
| 2 | Boards / lists / cards API, fractional positions, validation, Swagger | ✅ 78 tests | 2026-12-20 |
| 3 | Card details: checklist, comments, labels, assignees, attachments (GridFS), activity log | ✅ 90 tests | 2026-12-20 |
| 4 | Client foundation: Vite, router, auth, Redux, Axios, theme, workspace pages | ✅ 91 server + 54 client tests | 2026-12-20 |
| 5 | Board UI: lists and cards, move buttons, card dialog, optimistic updates | ✅ 68 client tests | 2026-12-20 |
| 6 | Real time: socket rooms, presence, live comments, Redux socket middleware | ✅ 100 server + 72 client tests | 2026-12-20 |
| 7 | Urgent tasks (heap), overdue-email job, `/ops`, seed, Postman | ✅ 115 server tests | 2026-12-20 |
| 8 | Quality pass, README, deploy both apps, live checks, `v1-live` | 🟡 build part done (README, TESTING.md, render.yaml, CSP and width checks, fresh-clone rehearsal); deploy waits for the owner's review | 2026-12-20 |

---

## Open questions for the owner
None right now. (The 4 planning questions were answered on 2026-12-20; see the decisions table.)

## Waiting for the owner
- **Review and test** locally: TESTING.md §3 is the checklist (seed first: `cd server && npm run seed`). Nothing is pushed yet: all phases are committed on local `main`.
- **Deploy (after review):** create the GitHub repo `Portfolio-Project-5` and push; on Render, New → Blueprint from the repo (`render.yaml` creates `tasksync-api` and `tasksync`); type the `sync: false` values (Atlas `MONGODB_URI` with database `tasksync`, Brevo SMTP user/password, `MAIL_FROM`, optional `OPS_USER`/`OPS_PASSWORD`); if Render assigns different URLs, update the three places named at the top of `render.yaml`; seed Atlas with `npm run seed -- --remote` (asks you to type the database name); then the live checks in TESTING.md §3 and `v1-live`.
- **Check on the live site** (Project 4 lesson: test the deployed configuration): the refresh cookie through the /api rewrite, WebSockets to the API, and whether `TRUST_PROXY_HOPS=3` gives the login limiter the real client IP (requests now arrive via the static site's rewrite).
- **Project 4:** the docs fix is committed locally in `../Portfolio Project 4` (`c1e9059`, 1 commit ahead of GitHub), **not pushed**, as the owner chose. Push it whenever you like with `git push` in that folder.

## Decisions made (and who decided)

| Topic | Decision | Who / when |
|---|---|---|
| Procedure | Same as Projects 1–4: planning docs first, then build phases autonomously, owner reviews before anything is pushed | Owner, 2026-12-20 |
| Folder | `Portfolio Project 5` (owner created it as "Portolio Project 5"; Claude fixed the typo, the folder was empty) | Owner + Claude, 2026-12-20 |
| Where planning was done | In the Project 4 session; building starts only once the owner opens this folder in a new session | Owner, 2026-12-20 |
| Push policy | Build and commit locally; owner reviews; then public repo `Portfolio-Project-5`, push, deploy, `v1-live` | Owner (carried from P4), 2026-12-20 |
| Everything else | Proposals B1–B20 in PROJECT_SPEC Part B §2, adopted unless the owner objects | Claude (delegated), 2026-12-20 |
| B-Q1 Phases | 8 build phases | Owner, 2026-12-20 |
| B-Q2 Course extras | Yes: add the course skills the brief leaves out (Part B §3) | Owner, 2026-12-20 |
| B-Q3 Decisions | Yes to all three: attachments in GridFS, catch-up overdue timer, one repo with `server/` + `client/` | Owner, 2026-12-20 |
| B-Q4 Project 4 docs | Fix the 3 lines and commit locally, **don't push** | Owner, 2026-12-20 |
| Cross-site cookie (B2 fallback) | The client always calls `/api` on **its own origin**: Vite's proxy locally, a Render static-site rewrite (`/api/*` → API URL) live. The refresh cookie is then first-party (`SameSite=Strict`), so Safari's third-party-cookie blocking doesn't matter. WebSockets can't go through the rewrite, so Socket.io connects to the API directly with the access token (no cookie). Fallback: `COOKIE_SAMESITE=none` + absolute API URL. Check at deploy: the rewrite's latency and that `req.ip` is still the visitor's (login limiter) | Claude, 2026-12-20 |
| Refresh tokens | Random 32-byte strings stored as SHA-256 hashes (not JWTs), rotated on every use, family revoked if a used one comes back; TTL index cleans up. So `JWT_SECRET` is the only token secret | Claude, 2026-12-20 |
| CSRF on cookie routes | `/auth/refresh`, `/logout`, `/logout-all` need an `X-TaskSync-Client: 1` header (a form can't send it; another site's script needs a CORS pre-flight we refuse). No csurf | Claude, 2026-12-20 |
| Invite links | `CLIENT_URL/invite#token=…`: the token is in the fragment, which never reaches a server log. Accepting needs the invited address. The link is also returned to the owner (demo addresses are never emailed) | Claude, 2026-12-20 |
| Move API | `{ listId, index }`; the server computes the fractional position from current siblings; rebalances return `reordered` | Claude, 2026-12-20 |
| Card fields in Phase 2 | Assignees, labels, due date, priority and done went into Phase 2's card PATCH (the brief lists them in Phase 3); Phase 3 keeps checklist, comments, attachments, activity | Claude, 2026-12-20 |
| Assignees | Owners and members only (a viewer couldn't update the card) | Claude, 2026-12-20 |
| Limits | 50 lists per board, 500 cards per list, 8 labels, 10 assignees, 50 checklist items, 10 attachments of 5 MB | Claude, 2026-12-20 |
| Multi-tab refresh | Server: 10 s reuse grace; client: Web Locks around refresh | Claude, 2026-12-20 |
| Client UI services | Context for the screen-reader announcer and toasts; native `<dialog>` for modals and confirmations (no window.confirm) | Claude, 2026-12-20 |
| Client CSP | Defined once in `client/csp.js`; served by `vite preview` locally, copied into render.yaml | Claude, 2026-12-20 |
| Unknown `/api` routes | 401 before 404 for callers without a token (authenticate runs first); 404 with a token | Claude, 2026-12-20 |

---

## Facts checked during planning (2026-12-20)
- **Course alignment:** every technology in the brief is in `../Coding Ninjas - What I Learned.pdf`: React 19, Vite, React Router, Redux Toolkit + middleware, Axios, styled-components, hooks, Express, Mongoose, Atlas, JWT, bcrypt, express-validator, Multer, Nodemailer, Winston, Swagger, cors, dotenv, Socket.io, node:test, Postman, Render. The brief's "not used" list (Redis, Firebase, GraphQL) matches the course's "mentioned but not practised" list.
- **Careful points:** the background job uses Node timers (course: "task queues and scheduling"), not node-cron; React is tested with node:test only (no Jest/Vitest/RTL), as in Project 3.
- **What's new compared with P1–4:** first React app talking to our own API; two apps and two Render services; many users editing one board live (rooms, presence, live comments); roles per workspace enforced on the server; cross-origin auth (JWT + CORS + socket handshake); a custom Redux middleware; a timer-driven background job; fractional ordering with optimistic updates and rollback.
- **Known constraints:** Render free plan sleeps after 15 min (timers stop; job must catch up); Render's disk is wiped on restart (attachments in GridFS); styled-components needs `style-src 'unsafe-inline'`; Render has 3 proxies (`trust proxy` 3, P4 lesson).
- **Accounts already available from Project 4:** GitHub (`neerajnagala40-Hash`), MongoDB Atlas (cluster `hirehub`, AWS Mumbai; TaskSync gets its own database `tasksync` and its own user), Brevo (verified Gmail sender, free 300/day), Render (Singapore). Nothing new is needed until deploy.
- **Local tools:** Node 24, local MongoDB (Homebrew), mongosh, Chrome with the Claude extension connected.

## How to resume
1. Open `Portfolio Project 5` in Claude Code (a new session).
2. Claude reads this file and PROJECT_SPEC.md (CLAUDE.md tells it to).
3. Answer the 4 open questions above (a word each is enough).
4. Say "start the build": Claude runs Phases 1–8, committing after each, explaining each in plain words, and stops only for the owner's review before pushing.

## Session log
- **2026-12-20 (build session 1):** owner answered the 4 questions (8 phases; course extras yes; GridFS + catch-up timer + one repo yes; P4 docs fixed and committed, not pushed). Phase 1 built: config, logging, errors, security headers, auth with rotating refresh tokens, workspaces, roles Map + permission middleware, invites, 52 tests.
- **2026-12-20 (planning, from the Project 4 session):** owner shared the brief. Claude compared it with Projects 1–4, checked it against the course PDF (aligned), flagged 4 constraints (Render sleep vs timers, disk wipe vs attachments, styled-components vs CSP, invites for people without accounts), recommended 8 phases + planning, and wrote CLAUDE.md, PROJECT_SPEC.md, PROGRESS.md, README.md and the INTERVIEW_GUIDE.md skeleton. Folder renamed from "Portolio Project 5". 4 questions left for the owner.
