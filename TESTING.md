# TaskSync: Testing

Two kinds of testing: **automated tests** (one command per app) and a **manual checklist** for the owner's review before anything is pushed.

---

## 1. Automated tests

```bash
cd server
npm test               # everything: 115 tests (needs the local MongoDB running)
npm run test:unit      # pure logic only: 56 tests, no database (what Render's build runs)
npm run test:integration

cd ../client
npm test               # 74 tests, no browser or server needed (Render's build runs these too)
```

Tools: Node's built-in test runner (`node:test`) and `node:assert/strict`, plus **socket.io-client** for the live-update tests. No Jest, Vitest, supertest or React Testing Library (not course tools). Integration tests start the real app on a random port and send real HTTP requests with Node's `fetch` against the local `tasksync-test` database, emptied before each test. In test mode the config only accepts a local database whose name ends in `-test`, so tests can never touch development or production data.

### Server

| Area | File | Tests | What is checked |
|---|---|---|---|
| Config | `unit/config.test.js` | 8 | Dev defaults, production fails fast on missing secrets/SMTP/client URL, tests can't use a non-test or remote database, cookie SameSite rules |
| Permissions | `unit/permissions.test.js` | 7 | The role table (owner/member/viewer), role Map, last-owner rule |
| Positions | `unit/positions.test.js` | 8 | Fractional positions: start, end, middle, gaps used up → rebalance |
| Tokens + email | `unit/tokens-and-email.test.js` | 8 | JWT algorithm pinned, expiry, refresh-token hashing, email templates escape HTML, demo addresses never emailed |
| Activity text | `unit/activity-text.test.js` | 5 | Readable log lines for every card change |
| File types | `unit/file-types.test.js` | 4 | Magic-byte detection (PDF/PNG/JPEG/text), disguised files refused, safe download names |
| Login limiter | `unit/attempt-limiter.test.js` | 5 | Limit, retry time, window, reset, memory cap |
| Presence | `unit/presence.test.js` | 2 | One person across tabs counted once, empty boards forgotten |
| Urgency + reminders | `unit/urgency-and-reminders.test.js` | 6 | Urgency order, heap top-k equals a full sort of 300 cards, one reminder per due date |
| Postman | `unit/postman.test.js` | 3 | Every request is a real route, every request has a test, committed JSON is current |
| Auth | `integration/auth.test.js` | 13 | Register/login, refresh rotation, reuse detection (theft revokes the family), two tabs refreshing at once, CSRF header, logout everywhere |
| Workspaces | `integration/workspaces.test.js` | 11 | Roles enforced on the server, invites (link, accept, wrong email), last owner can't leave, simultaneous demotions |
| Boards | `integration/boards.test.js` | 10 | Default lists, viewers stopped, moves and rebalancing, limits, cascade deletes |
| Card details | `integration/card-details.test.js` | 8 | Assignees must be members, checklist, comments (edit own, owners moderate), attachments (GridFS, type check, size, download headers) |
| Live updates | `integration/sockets.test.js` | 8 | Bad/missing token refused, outsiders can't join, change reaches others but not the sender, no leak between boards, presence, removed member kicked, board deletion, role change |
| Urgent, reminders, ops | `integration/urgent-reminders-ops.test.js` | 5 | Ranking and limit, removed workspaces excluded, one digest per person, no duplicates, re-armed on due-date change, demo addresses skipped, /ops basic auth |
| Docs | `integration/docs.test.js` | 3 | Swagger lists exactly the real routes, page served under its CSP |
| Seed | `integration/seed.test.js` | 1 | Demo logins work, overdue data exists |

### Client

| Area | File | What is checked |
|---|---|---|
| Colours | `contrast.test.js` | Every text/background pair meets WCAG AA (4.5:1 text, 3:1 borders and focus) |
| Navigation | `navigation.test.js` | `safeNext` blocks open redirects, invite token parsing, permission helper |
| Slices | `slices.test.js` | Auth status flow, store reset on logout, workspaces and boards reducers, memoised selectors |
| Board | `board.test.js` | Version ordering (late events ignored), rebalance, deleted cards never come back, comment counts, shared files identical to the server's, due dates, form change diff, checklist reducer |
| Socket middleware | `socket.test.js` | With a fake socket: connect with the current token, join/leave, messages → store, reconnect → rejoin and reload, logout → disconnect |
| Deploy config | `render-config.test.js` | render.yaml's CSP equals `buildCsp()`, and the /api rewrite and socket URL point at the same API |

---

## 2. Checks run during the build (2026-12-20)

- **Browser walkthroughs** on localhost for every phase (sign-up, invites, roles, board, card dialog, uploads, activity, urgent page).
- **Live updates in two tabs:** a card added and moved in one tab appeared in the other without reloading; presence showed the person once.
- **Content Security Policy:** the production build served by `vite preview` with the production headers; every page visited (workspaces, workspace, board, card dialog, activity, urgent, 404) with a `securitypolicyviolation` listener: **0 violations**, socket connected.
- **Widths 360 / 768 / 1024 / 1440 px:** no page overflows sideways (the board's lists scroll inside their own area, on purpose). Found and fixed: the header overflowed by 31 px at 360 px.
- **Production config:** checked that the server accepts exactly the variables in `render.yaml` (secure SameSite=Strict cookie, 3 trusted proxies, CORS limited to the React site) and refuses to start without SMTP settings.
- **Fresh clone:** `git clone` into an empty folder, `npm ci` and the same build commands Render runs, for both apps.

---

### Live site (2026-12-20)
- **Lighthouse** (PageSpeed Insights, Lighthouse 13): home page and log-in page, mobile and desktop: **100 / 100 / 100 / 100** (Performance, Accessibility, Best Practices, SEO). The first run scored 96 on Best Practices: the session check's expected 401 was logged as a console error, and source maps were missing. Both fixed (INTERVIEW_GUIDE §10, #15).
- **Health and wiring:** `/healthz` ok with the database up; the site's `/api` rewrite reaches the API; the built site connects live updates to the API's address; the API accepts Socket.io connections from the site and refuses other origins; 0 CSP violations on the public pages.
- **Owner:** logged in with the demo accounts on the live site after seeding Atlas; the session survives a reload (refresh cookie through the /api rewrite).
- **Live updates across devices (owner):** a card changed on a phone appeared on a desktop within a second.
- **Login lockout (owner):** wrong passwords for one account → "Too many failed attempts. Try again in 15 minutes". This proves the per-account limit; the per-IP limit depends on `TRUST_PROXY_HOPS` and wasn't tested separately.

## 3. Manual checklist (owner, before pushing)

Start MongoDB, then: `cd server && npm run seed && npm run dev`, and in another terminal `cd client && npm run dev`. Open http://localhost:5173.

**Accounts and roles**
- [ ] Log in as `owner@tasksync.demo` (password in README). Log out. Log in as `viewer@tasksync.demo`: no "New board", no "Add a card", the card dialog is read-only.
- [ ] Reload the page while logged in: you stay logged in. Open a second tab: both work.
- [ ] Owner → workspace → invite any email as a member. The link appears (demo addresses aren't emailed; real ones are sent to Ethereal in development, with a preview link in the server log).

**Board**
- [ ] Add a list, add cards, rename a list, move a list left/right.
- [ ] Focus a card with Tab and press **Alt + →**: it moves to the next list and stays focused. A screen reader announces the move.
- [ ] Open a card: change priority, due date, assignees, labels; add checklist items and tick one; comment; attach a small PDF and download it. Press Escape: focus returns to the card.
- [ ] Activity panel lists everything you just did.

**Live (two browsers, e.g. Chrome and a private window)**
- [ ] Owner in one, member in the other, on the same board: both avatars appear in the header.
- [ ] Moving, editing and commenting in one appears in the other within a second.
- [ ] Owner removes the member from the workspace: the member's board is replaced by an explanation.
- [ ] Stop the API for a few seconds: the header shows "Reconnecting…"; start it again: the board catches up.

**Urgent and reminders**
- [ ] "My urgent tasks" as the member: overdue cards first.
- [ ] Server log after start-up: "Overdue reminders sent" with `skippedDemo` (demo addresses are never emailed).

**Keyboard and screen sizes**
- [ ] Tab through every page: the focus ring is always visible; "Skip to content" appears first.
- [ ] Browser dev tools at 360 px: header fits, board lists scroll sideways, the card dialog fits.

**After deploying (Render)**
- [ ] Health: `https://tasksync-api-t1i8.onrender.com/healthz` → `ok`.
- [ ] Log in on the live site, reload (the refresh cookie must survive: it goes through the /api rewrite).
- [ ] Two devices on one board: live updates work (WebSocket to the API).
- [ ] `/ops` asks for the password; the reminders section shows a last run.
- [ ] Lighthouse on the live landing page and a board (accessibility and best practices).
