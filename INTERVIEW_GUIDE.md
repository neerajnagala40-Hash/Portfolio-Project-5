# Interview Guide: TaskSync (Portfolio Project 5)

> The code shows **what** exists. This guide records **why**, what was left out, and the trade-offs, so every decision can be explained in an interview.
> Written **alongside** the code, phase by phase (11 sections from `../Project Interview Guide Checklist for every project.pdf`).

**Progress:** Phase 0 ✅ · Phases 1–7 ✅ 2026-12-20 · Phase 8 ✅ live 2026-12-20

> ### ⏰ Before an interview (do this 2–5 minutes ahead)
> 1. **Wake the free servers.** Render's free plan sleeps after 15 minutes without visitors, and the first load then takes up to a minute. Open https://tasksync-api-t1i8.onrender.com/healthz (wait for `"status":"ok"`), then https://tasksync-scd4.onrender.com. Do the same for the other Render-hosted projects you might show.
> 2. **Log in once** as `owner@tasksync.demo` (password in the README) and open a board, so nothing is slow while they watch.
> 3. **Have the live demo ready:** a second browser or private window logged in as `member@tasksync.demo` on the same board, to show live updates.
> 4. If you tried wrong passwords recently, an account may be locked for 15 minutes: use another demo account.

---

## 1. Overview
**What it does:** a real-time team task board. Teams work in workspaces with roles (owner / member / viewer), organise boards of lists and cards, and see each other's changes, comments and presence live. A background job emails assignees about overdue cards; "My urgent tasks" ranks a user's cards across every board.

**Who it's for:** small teams; for hiring managers, evidence of full-stack skill: a React client and an own Node API working together, real-time sync, permissions enforced on the server, and a background job.

**Main user flows:** *(filled in during Phases 1–5)*

**Where it sits in the portfolio:** P1 static site → P2 plain JS app → P3 React + Firestore (no own backend) → P4 own backend (EJS + REST) → **P5 joins an own React client to an own API, live, for many users at once.**

## 2. Architecture
*(Phase 1+.)* Planned: one repo with `server/` (Express REST API in MVC folders + Socket.io + jobs) and `client/` (React + Vite, feature slices). **REST for commands, Socket.io for broadcasting:** the client changes data with an HTTP request; after the database write succeeds, the server broadcasts the new state to the board's room. The server is the single source of truth.

## 3. Database design
*(Phase 1–3.)* Planned collections: User, Workspace (embedded members with roles), Board, List (position), Card (position, assignees, due date, priority, checklist, labels, attachments → GridFS), Comment, Activity, Invite.

## 4. API reference
*(Phase 2; Swagger at `/api-docs`.)*

## 5. Technical decisions
| Decision | Why | Trade-off |
|---|---|---|
| Access JWT (15 min) in memory + refresh token in an httpOnly cookie | A script injected into the page (XSS) can't read an httpOnly cookie, and the in-memory token dies with the tab; nothing sits in localStorage | More moving parts: a refresh endpoint, rotation, and the client must retry once on 401 |
| Refresh tokens are random strings, stored hashed, not JWTs | They must be revocable (logout, theft); a JWT can't be "un-issued" before it expires. SHA-256 (not bcrypt) because 32 random bytes can't be guessed, and it gives a stable lookup key | One database read per refresh (every 15 min per user: cheap) |
| Rotation + reuse detection by "family" | If an already-used refresh token comes back, a copy exists somewhere: revoke every token from that login | A legitimate double refresh (two tabs at once) loses one; the client handles that by refreshing in one place only |
| Client calls `/api` on its own origin (Vite proxy / Render rewrite) | The refresh cookie is first-party, so `SameSite=Strict` works and Safari's third-party-cookie blocking doesn't apply | Each API call takes one extra hop through Render's static-site proxy; WebSockets can't use it, so the socket connects directly with the token |
| Custom `X-TaskSync-Client` header on cookie routes | CSRF defence in depth on the only routes a cookie authenticates; no csurf (not a course tool) | Non-browser clients must send it too (documented in Swagger) |
| Members embedded in the workspace | Read on every permission check; tens of members at most; one document = one read | A huge workspace (thousands of members) would make the document big; then a separate Membership collection |
| Role Map (userId → role) per request | O(1) for the caller's role and for "is every assignee a member?" checks later | Built per request (O(members)); a cache would need invalidation on role changes |
| 404 for non-members, 403 for members without the right | Doesn't reveal that a workspace exists to strangers; members get a clear "viewers can't edit" | Debugging "why 404?" needs the logs |
| "Keep one owner" inside the update query | `$elemMatch` "another owner exists" makes the check and the write one atomic step; two owners demoting each other at once can't both win | The condition is harder to read than an if statement (commented in code) |
| Fractional positions (`(a + b) / 2`) with rare rebalancing | A move writes one document instead of renumbering the list; ties broken by id so every client sorts the same | After ~30 moves into the same gap precision runs out: the list is renumbered in one `bulkWrite` and the response lists the new positions (`reordered`) |
| Move API takes `{ listId, index }`, not a position | The server computes the position from the siblings it reads now, so a client with a slightly stale view still lands the card where the user meant | One extra read (the siblings) per move |
| `GET /boards/:id` returns board + lists + cards + members | The board page renders after one request; no waterfall | A board with thousands of cards would need paging; limits are 50 lists × 500 cards |
| `workspace` copied onto lists, cards and comments | Every permission check is two reads (resource + workspace) instead of a chain | Denormalised data must never change; it doesn't (things can't move between workspaces) |
| Comments in their own collection; checklist and attachment records embedded | Comments grow without limit (16 MB document cap) and are paged; checklists and attachment metadata are small and always shown with the card | Two queries for a card's detail view |
| `version` number on boards, lists and cards, `$inc` on every write | Socket events can arrive out of order; clients drop an event older than what they have | Clients must compare versions (one line in a reducer) |
| "Write, then announce" via EventEmitter | Controllers emit after the database write succeeds; the activity log and sockets listen. Nobody hears about a change that didn't happen | The activity row is written just after the response, so a crash in between loses one log line |
| Assignees must be owners or members | A viewer can't update a card they're responsible for | Owners must promote someone before assigning them |
| Hand-written OpenAPI + a test that compares it with Express's routes | swagger-jsdoc isn't a course tool; the test fails the build if a route is undocumented or a documented route is gone | The spec is long; builder helpers keep each route to one entry |
| Attachments in GridFS via Multer memory storage | Render's disk is wiped on restart; GridFS keeps files with the data, in 255 kB chunks | Files count against the free Atlas 512 MB; limits of 5 MB × 10 per card |
| File type from magic bytes, allow-list only | The name and the browser's Content-Type are chosen by the uploader; the first bytes aren't | Only PDF/PNG/JPEG/text; adding a type means adding a signature |
| Downloads always `Content-Disposition: attachment` with the detected type | An uploaded HTML/SVG can never render as a page on the API's origin | Images can't be previewed inline from the API URL (the client builds a preview from the downloaded blob) |
| Permission check before Multer | A viewer's 5 MB upload is refused before it's read into memory | — |
| Checklist and attachment changes as single atomic updates (`$push`, positional `$set`, `$pull`) | Two people changing different items at once don't overwrite each other (load-modify-save would) | Limits checked in the filter (`checklist.49` must not exist) instead of in JS |
| `commentCount` counter with `$inc` | The board shows counts without counting comments per card; `$inc` is atomic under bursts | Must be kept in step on create and delete (tested) |
| Authors edit only their own comments; owners may delete any | Editing someone else's words is worse than deleting them | — |
| Activity rows written by an event listener | Controllers stay about their resource; one change → one log line, built when it happened (titles may change later) | Written just after the response (eventually consistent by milliseconds) |
| 10-second reuse grace for refresh tokens + Web Locks on the client | Cookies are shared between tabs: two tabs refreshing at once would look like theft and log the user out everywhere. Web Locks serialise refreshes across tabs; the grace window is the server-side backstop | A thief who replays a token within 10 s of the user isn't caught by reuse detection (still needs the httpOnly cookie) |
| One Axios instance with interceptors | Token, CSRF header and socket id added in one place; an expired token is refreshed once (shared promise) and the request retried | The store is injected (`connectHttp`) to avoid a circular import |
| React 19 `useActionState` + `useFormStatus` for every form | Pending state and errors without hand-written `loading` flags; the submit button reads the form's status itself | Uncontrolled inputs: values come from `FormData`, and errors keep what the user typed via `defaultValue` |
| Every page `React.lazy` | The first load only downloads the shell and the page visited | A short spinner the first time a page is opened |
| Context API for the screen-reader announcer and toasts | Any component can announce "card moved" or show "invite sent" without prop drilling; Redux holds data, Context holds UI services | — |
| Native `<dialog>` for modals and confirmations | The browser traps focus, handles Escape and returns focus; no window.confirm | — |
| Redux reset on logout and session expiry | The next person on the browser never sees the previous user's boards | — |
| `?next=` checked by `safeNext()` | Stops open redirects (`//evil.com`) after login | Only same-site paths |
| Colour pairs listed in the theme and tested for WCAG AA | Contrast is checked on every `npm test`, not by eye | New colours must be added to the list |
| Moving cards with buttons and Alt + arrow keys, not drag-and-drop | Drag-and-drop libraries aren't course tools, and keyboard moves work for everyone, including screen-reader users (each move is announced) | Less "natural" for mouse users than dragging |
| `useOptimistic` for card moves | The card jumps immediately; when the request settles React falls back to Redux, which holds the server's answer, so a failure rolls back by itself | The optimistic copy is only shown during the request |
| Version number on every card/list, "keep the higher version" in the reducer | Socket events and HTTP answers can arrive in any order; an older copy never overwrites a newer one. Deleted ids are remembered so a late event can't bring a card back | One number per document to maintain on the server |
| Card id in the URL (`?card=`) | A card can be linked to, and Back closes the dialog | — |
| Shared pure files copied to the client (`positions.js`, `card-fields.js`) with a test that they're identical | Client and server compute positions and limits the same way, without a shared package | Copy step when they change; the test catches forgetting |
| Attachments downloaded with Axios into a Blob | The access token lives in memory, so a plain link can't carry it | The whole file is held in memory briefly (max 5 MB) |
| Socket.io only broadcasts; every change goes through REST | One path for validation, permissions and the database; sockets can't be used to write. Simple to test with plain HTTP | Two channels to reason about |
| Rooms `board:<id>` and `user:<id>`, membership checked on every join | A guessed board id gets nothing; workspace-level news (role change, removal) reaches all of a person's tabs | One database query per join |
| Removed members are pulled out of rooms at once | They stop seeing changes immediately, not at their next reconnect | The server tracks which workspace each joined board belongs to |
| Presence as a Map of Maps in memory | Fast, and one person with two tabs counts once | Single server only; several servers would need a shared store (Redis adapter isn't a course tool, and the free plan has one instance) |
| Socket logic in Redux middleware | Components dispatch normal actions; the middleware connects, joins, refreshes an expired token and reloads the board after a reconnect so missed events aren't lost | — |
| Urgent tasks ranked on the server with a size-k min-heap | One indexed query, then O(n log k) to keep the k most urgent (the root is the least urgent of the current top k). Pure function, tested against a full sort | For small n a sort would be just as fast; the heap shows the technique and scales |
| Reminder job on Node timers, idempotent via `reminderSentFor` | No scheduler library (not a course tool). Render's free plan sleeps and timers stop, but every run looks for all overdue, un-reminded cards, so the first run after waking catches up. A double run sends nothing twice. Changing the due date re-arms the reminder | Reminders can be late by up to the sleep time |
| A card is marked reminded only if every assignee's email succeeded | A failed send is retried at the next run | A person could get the same card twice if one of two assignees' emails failed |
| `/ops` JSON behind express-basic-auth, off unless configured | One admin, over HTTPS; constant-time compare and the same lockout as logins | Basic auth resends the password each request |
| Seed script with readline confirmation, refuses production, `--remote` + typing the name for Atlas | Wiping the live database by accident is the worst possible mistake | — |
| Postman collection generated from code, checked against the OpenAPI routes | The JSON can't be invalid or call a route that doesn't exist | Re-run `npm run postman` after changes (a test catches forgetting) |
| Invite token in the URL fragment (`#token=`) | Browsers never send fragments to servers, so tokens don't land in Render's logs or Referer headers | The client must read it with JavaScript (it does anyway) |

## 6. What we didn't use and why
| Not used | Why |
|---|---|
| Socket.io Redis adapter | One server is enough at this scale; it's the scaling path (documented in §9). Redis isn't in the course |
| Firebase | Building the backend shows more skill (and P3 already used Firestore) |
| GraphQL | Not practised in the course; REST + sockets cover every need |
| Drag-and-drop library | Not in the course; move buttons are also keyboard- and screen-reader-friendly |
| node-cron / scheduler libraries | Not in the course; Node timers plus an idempotent job do the work |
| Jest / Vitest / React Testing Library | Course rule: Node's own test runner; Redux logic is plain functions |

## 7. DSA in the project
| Feature | DSA | Why |
|---|---|---|
| My urgent tasks | Min-heap / priority queue (overdue, due date, priority) | Top k of n in O(n log k) |
| Card ordering | Fractional positions + sorting | A move writes one document, not the whole list |
| Role checks | Hash map (userId → role) | O(1) permission lookup per request |
| Presence | Map of Maps (board → user → socket count) | Several tabs per person count once |

## 8. Security, testing and deployment
**Security (Phase 1):** bcrypt cost 12 (4 in tests); dummy-hash compare so unknown emails take as long as wrong passwords; login limiter (5 failures per IP + email, 30 per IP, 15 min, own middleware: express-rate-limit isn't a course tool); JWT pinned to HS256 with issuer and audience; refresh cookie httpOnly, Secure in production, SameSite=Strict, path `/api/auth`; refresh rotation with reuse detection; CSRF header on cookie routes; CORS allow-list = the React site only; every text input checked with `isString()` first (no `{ "$gt": "" }`), `matchedData` only (no mass assignment); ids validated before queries (404 not 500); hand-written security headers with a `default-src 'none'` CSP on the JSON API; secrets redacted from logs; config refuses to start production without its secrets.

**Testing (Phase 8):** client 74 tests (+2: render.yaml's CSP equals `buildCsp()`, rewrite and socket URL agree). Production build under the production CSP (`vite preview`): every page visited, 0 violations, socket connected. Every page measured at 360/768/1024/1440 px in same-origin iframes: no sideways overflow after one fix. Production config checked with the exact `render.yaml` variables. Fresh clone: `npm ci` + Render's build commands for both apps.

**Testing (Phase 7):** server 115 tests (+15): urgency comparator and heap (same top 10 as a full sort of 300 cards), reminder selection (once per due date, re-armed when moved, skips done/future/unassigned), urgent endpoint (order, limit validation, removed workspaces excluded), reminder job (one digest per person, second run sends nothing, due-date change re-arms, demo addresses skipped but marked), /ops (401 + realm, wrong password, status JSON, no-store), seed (demo logins work, overdue data present), Postman (every request exists in the spec, every request has a test with named functions, committed JSON up to date). Browser: urgent page with the seeded demo member (3 overdue first).

**Testing (Phase 6):** server 100 tests (+10): presence unit tests; 8 integration tests with real `socket.io-client` connections: bad/missing token refused, outsiders can't join, change reaches others but not the sender, activity reaches everyone, no leak between boards, presence join/leave, removed member kicked and can't rejoin, board deletion reaches everyone, role change notifies. Client 72 tests (+4): the middleware with a fake socket (connect with current token, join, messages → store, reconnect → rejoin + reload, logout → disconnect). Browser: two tabs on one board, cards added and moved in one appear in the other; presence shows the person once.

**Testing (Phase 5):** client 68 tests: board reducer (load, version ordering, rebalance, deleted cards never come back, list deletion, other boards' events ignored, comment counts counted once), shared files identical to the server's, due-date status, form change diff (nothing sent when nothing changed), checklist editor reducer. Browser walkthrough: add cards, Alt + → move (announced, focus follows the card), card dialog (details, assignee, due date, checklist, comment, upload), Escape closes, reload shows everything persisted, activity panel, no console errors.

**Testing (Phase 4):** server +1 (the two-tabs refresh case, 91 total). Client: 54 `node:test` tests: every colour pair (WCAG AA), `safeNext` against open redirects, invite token parsing, avatar contrast, auth reducer (unknown → checking → authenticated, expiry message only for real sessions), store reset on logout, workspaces reducer (owner count, re-invite replaces, removed members, 404 forgets the cache), boards reducer and memoised selector. Browser check on the dev server: sign-up, workspace creation, invite to a demo address (link shown), opening the link as the wrong user (warning), switching to the invitee, sign-up with the email prefilled, accept, viewer sees no edit forms, reload keeps the session.

**Testing (Phase 3):** +12 (90 total): file types by magic bytes (a renamed .exe refused), safe filenames (path traversal, quotes, control characters), Content-Disposition with UTF-8 names; integration: concurrent checklist edits both kept, checklist cap, comment paging and the counter under a burst of 10, comment rights per role, upload → GridFS → download with the detected type, disguised/oversized/missing files and viewer uploads refused with nothing stored, cascade deletes of comments and files, and the activity log's exact sentences in order.

**Testing (Phase 2):** +26 tests (78 total): positions (midpoint, ends, clamping, precision exhaustion after ~30 moves, ties, rebalance), activity sentences, and integration: board creation with default lists, the one-response board payload, **every write route refused for viewers (403) and nothing changed**, strangers get 404, every card field saved and validated (including ignored extra fields), reorder with one write, moving across lists, a real rebalance, moving to another board's list refused, list CRUD with cascade, removed members unassigned, workspace deletion cascade, Swagger covers exactly the real routes.

**Testing (Phase 1):** 52 tests with `node:test`: 28 unit (config, permission table and role map, tokens and JWT attacks, email templates, attempt limiter) and 24 integration against the local `tasksync-test` database through real HTTP (fetch, no supertest): sign-up, login, lockout, refresh rotation, theft detection, simultaneous refreshes, logout everywhere, CORS, headers, workspaces, invites (email, preview, forwarded link refused, replacement, decline), role checks for every role, the last-owner rule including two owners demoting each other at once.

## 9. Known limitations and scaling
- One server process: sockets, presence and the job live in memory. Scaling path: Socket.io Redis adapter, a shared presence store, a durable job queue.
- Render's free plan sleeps after 15 minutes, so the overdue job can't run on a strict schedule; it catches up when the server wakes (documented honestly).

## 10. Challenges and fixes
| # | Challenge | Cause | Fix |
|---|---|---|---|
| 1 | Planning: the brief's background job, attachments and styled-components each clash with the free hosting or the security policy | Render's free plan sleeps (timers stop) and wipes its disk; styled-components injects `<style>` tags at runtime | Proposed a catch-up, idempotent reminder job; attachments in GridFS (P4 pattern); `style-src 'unsafe-inline'` with the reason documented (P3 trade-off). See PROJECT_SPEC B5, B10, B14 |
| 2 | Planning: the refresh cookie would be a third-party cookie (the React site and the API are different `onrender.com` sites; `onrender.com` is a public suffix), which Safari blocks | Browsers treat cookies on another site's requests as third-party | The client calls `/api` on its own address: Vite's dev proxy locally, a Render static-site rewrite live. The cookie becomes first-party and can be `SameSite=Strict`. The socket connects directly with the token, since rewrites don't carry WebSockets |
| 3 | Every invite returned 500 "Cannot read properties of null" | Mongoose 9 ignores the old `new: true` option of `findOneAndUpdate`, so an upsert returned the document *before* the write (null for a new invite) | `returnDocument: 'after'` (the MongoDB driver's own option) in every call |
| 4 | Every workspace route that needed the workspace crashed | The access middleware built `{ workspace, …, [resource]: doc }`; for resource `workspace` the computed key overwrote the loaded workspace with `null` | Put the computed key first so the loaded workspace wins; a test covers each route |
| 8 | Opening TaskSync in two tabs at once could log the user out everywhere | Cookies are shared between tabs: both tabs refreshed with the same cookie at the same moment, and the second looked like a stolen token, so its whole family was revoked | Client: refreshes serialised across tabs with the Web Locks API. Server: a used token presented again within 10 s gets a new token in the same family. A test runs two "tabs" refreshing at once |
| 9 | Invited newcomers who went through "Log in as …" got an empty sign-up form | The login page's "Create an account" link kept `next` but dropped the invited `email` | Both auth pages pass `email` along with `next`; found in the browser walkthrough |
| 10 | After saving a card, the Priority box jumped back to its old value (the save had worked) | React 19 resets a form after its action finishes; a `<select>` resets to the value it had when it first appeared | The form gets a new `key` (the saved card's version) after each save, so it is re-created from the saved card |
| 11 | The board's live-event reducer received the whole Redux action instead of the event | I passed a helper with the signature `(state, event)` straight in as a case reducer, which receives `(state, action)` | Wrapped it: `applyBoardEvent(state, action.payload)`; caught by the unit tests |
| 12 | `?limit=3` on the urgent endpoint was ignored | The shared `validData()` helper only reads validated *body* fields by default | Pass `['query']` for query parameters; the integration test caught it |
| 13 | A card due tomorrow morning showed "Due today" | "Today" was computed as "less than 24 hours away" | Compare calendar dates in the user's time zone |
| 14 | At 360 px the header pushed the account button off-screen, and "My urgent tasks" was simply hidden on phones | The header had fixed gaps and three text labels; hiding the link was a shortcut that left phone users with no way to the page | Short labels below 480 px ("Urgent", logo icon only, no first name). Found by measuring every page in 360 px iframes, since Chrome won't shrink its window that far |
| 15 | Lighthouse Best Practices 96 on the live site: "errors logged to the console" | On every page load the app called `/api/auth/refresh` to restore a session; for a visitor who never logged in, the expected 401 is still logged by the browser as a red error | A yes/no flag in localStorage ("this browser has a session"; no token, no user data) set on login and cleared on logout/expiry; without it, no refresh request is made. Also shipped source maps (the code is public anyway). Only visible on the deployed site, in a real Lighthouse run |
| 16 | After deploying, the site called the wrong API address and the API refused the site's live-update connections | Render appends a random suffix to service names (`tasksync-api-t1i8`), so the addresses guessed in render.yaml were wrong; and editing render.yaml doesn't overwrite an env var that already exists on a service | Put the real addresses in render.yaml (a test keeps the CSP, rewrite and socket URL consistent), changed CLIENT_URL in the dashboard, then verified with curl: CORS header present for the site's origin, absent for others |
| 7 | Checklist and attachment tests sent `undefined` ids | The JSON plugin that turns `_id` into `id` was only on the card schema; Mongoose plugins don't apply to embedded schemas | Added the plugin to the checklist-item and attachment schemas; the API now says `id` everywhere |
| 6 | The docs test couldn't see most routes | Express 5's router doesn't expose the path a sub-router is mounted at (Express 4 had a regexp on each layer) | The API router records its own mounts (`router.mounts`) and the route lister walks them |
| 5 | The "two owners demote each other at once" test failed sometimes with 403 instead of 409 | The requests weren't truly simultaneous: the second was checked after the first finished, so its caller was no longer an owner (403 from the middleware, not 409 from the atomic guard) | Both outcomes keep exactly one owner, which is the real rule: the test now asserts one success and one refusal, and that one owner remains |

## 11. Likely interview questions
Complexity: 1 recall · 2 explain a choice · 3 how it works + trade-off · 4 deeper mechanics / debugging story · 5 design under constraints or scaling.

**Q1. Why REST for changes and Socket.io only for broadcasting, instead of sending everything over the socket?** · *Complexity: 3/5*
REST gives validation, status codes, Swagger docs and easy testing for every change; the socket only tells other viewers what changed after the database accepted it. If the socket drops, nothing is lost: the client refetches and carries on.

**Q2. How do you stop a viewer from editing if they call the API directly?** · *Complexity: 3/5*
Every write route goes through permission middleware that looks up the user's role in the workspace (a Map) and checks it against a permission table. The UI hiding buttons is only convenience; the server is the gate.

**Q3. Why fractional positions for ordering?** · *Complexity: 3/5*
Moving a card between neighbours at positions 1 and 2 gives it 1.5, so only that one card is written. The trade-off is floating-point precision: after many moves into the same gap, the list is renumbered in one bulk write.

**Q4. How will the overdue reminder job work on a server that sleeps?** · *Complexity: 4/5*
It runs at start-up and on a timer while awake, and each card remembers which due date it was reminded for. Missed runs are simply caught up on the next wake, and nobody is ever emailed twice. A paid plan could add a scheduled Render cron job, but the job itself wouldn't change.

**Q5. Where is the access token stored on the client, and why not localStorage?** · *Complexity: 2/5*
In memory (the Redux store). Any script running in the page can read localStorage, so one XSS bug would leak every token. In memory, the token disappears when the tab closes; the httpOnly refresh cookie (which JavaScript can't read) gets a new one silently.

**Q6. Why are refresh tokens not JWTs?** · *Complexity: 3/5*
They must be revocable: logout, "log out everywhere" and theft detection all need the server to say "this one no longer works". A JWT is valid until it expires whatever the server thinks. So refresh tokens are random strings whose SHA-256 hash is stored; revoking is one update.

**Q7. What is refresh-token rotation and reuse detection?** · *Complexity: 4/5*
Every refresh swaps the token for a new one and marks the old one used. All tokens from one login share a "family". If a used token is presented again, two parties hold copies (the user and a thief), and the server can't tell which is which, so it revokes the whole family and both must log in again. A test steals a cookie and checks exactly that.

**Q8. Two tabs refresh at the same moment with the same cookie. What happens?** · *Complexity: 4/5*
The token is found and marked used in one atomic `findOneAndUpdate`, so exactly one request wins; the other sees a used token. (That would look like theft, which is why the client funnels refreshes through one shared promise.)

**Q9. How do you prevent CSRF without csurf?** · *Complexity: 3/5*
Only three routes use a cookie (refresh, logout, logout-all). The cookie is `SameSite=Strict`, and those routes need a custom header that HTML forms can't send and other sites' scripts can't send without a CORS pre-flight, which the allow-list refuses. Every other route uses a Bearer token, which browsers never attach automatically.

**Q10. Why does a non-member get 404 but a viewer gets 403?** · *Complexity: 2/5*
404 for strangers doesn't confirm the workspace exists (ids could be guessed or leaked). A viewer already knows it exists, so 403 with "viewers can't edit" is more helpful.

**Q11. How do you make sure a workspace always has an owner, even under concurrency?** · *Complexity: 5/5*
The rule lives in the update's filter: demoting or removing an owner only matches if `members` contains another owner (`$elemMatch`, `user: { $ne: target }`). MongoDB applies filter and update atomically on one document, so two owners demoting each other at once can't both succeed. A check in JavaScript followed by a write would have a gap between them.

**Q12. Why is the role lookup a Map?** · *Complexity: 2/5*
Hashing: one pass over the members builds userId → role, then every lookup is O(1): the caller's role, and later "is every assignee a member of this workspace?" for each assignee without rescanning the array.

**Q13. Why embed members inside the workspace document?** · *Complexity: 3/5*
They're read on every request (permissions), are few, and belong to exactly one workspace, so embedding means one read and atomic updates. A multikey index on `members.user` makes "my workspaces" fast. With thousands of members per workspace, a separate collection would be better.

**Q14. How do invites work for someone without an account?** · *Complexity: 3/5*
The owner invites an address with a role; the server stores a hashed random token for 7 days and emails a link with the token in the URL fragment. The invite page previews it publicly (knowing the token is the permission), the person registers with that address, and accepting adds them to the members atomically (`$ne` guard, so double clicks add them once). A forwarded link is refused for any other address.

**Q15. Why put the invite token after `#` in the link?** · *Complexity: 3/5*
Browsers don't send the fragment to the server, so the token can't appear in access logs, proxies or the Referer header. The React page reads it and sends it in a POST body.

**Q16. How does the login limiter work, and what are its limits?** · *Complexity: 3/5*
Two fixed windows in memory: 5 failures per IP + email and 30 per IP, 15 minutes. It needs the right client IP, hence `trust proxy` = 3 on Render (a Project 4 lesson). It lives in one process's memory, so it resets on restart and isn't shared across instances; a shared store would be the scaling path.

**Q17. Why validate with `isString()` before everything else?** · *Complexity: 2/5*
JSON can carry objects: `{ "email": { "$gt": "" } }` would turn an equality filter into "any email". Refusing non-strings at the edge stops NoSQL injection before a query is built.

**Q18. What does the config module do at start-up?** · *Complexity: 2/5*
It turns environment variables into one frozen object, gives development and tests safe defaults, refuses tests on anything but a local `-test` database, and in production refuses to start, listing every missing or weak secret, rather than failing later on the first login.

**Q19. Walk me through moving a card.** · *Complexity: 3/5*
`POST /cards/:id/move { listId, index }`. Validation, then the permission check (card → workspace → role). The server reads the target list's other cards sorted by position, computes the midpoint between the neighbours at that index, and updates only the moved card (`$set` list and position, `$inc` version). Then it announces `card.moved`; the activity log and the board's socket room hear about it.

**Q20. What happens when fractional positions run out of precision?** · *Complexity: 4/5*
Doubles have 52 bits of fraction, so halving one gap repeatedly gives about 30 safe moves before the gap drops below 1e-6 (the unit test measures it). Then `positionAt` reports `rebalance: true` and the server renumbers that list to 1024, 2048, … in one `bulkWrite`, with the moved card at its index. The response's `reordered` array gives clients every new position.

**Q21. Two people move cards into the same gap at the same moment. What happens?** · *Complexity: 4/5*
Both get the same midpoint. Sorting by position then id makes every client show the same order, and the next move into that spot sees equal neighbours and rebalances. Nothing breaks; the worst case is an order neither person chose exactly, which the next move fixes.

**Q22. Why does the move API take an index instead of a position?** · *Complexity: 3/5*
The user means "put it third", and the client's copy of the list may be a moment old. The server computes the position from the current siblings, so the intent holds even if someone else just changed the list.

**Q23. Why copy the workspace id onto every list, card and comment?** · *Complexity: 3/5*
Permission checks need the workspace's members. With the id on the card, it's two reads (card, workspace) instead of card → list → board → workspace. It's safe to denormalise because the value never changes.

**Q24. Why not embed comments in the card?** · *Complexity: 3/5*
A busy card could collect thousands of comments; a MongoDB document is capped at 16 MB and every card read would carry them. Comments get their own collection with a `{ card, createdAt }` index for paging, and the card keeps a `commentCount` so the board doesn't count them on every load.

**Q25. How do you stop a client from setting fields it shouldn't, like `board` or `version`?** · *Complexity: 2/5*
Controllers only use `matchedData()`: fields that a validation rule declared. Anything else in the body is dropped. A test sends `board`, `version` and `commentCount` and checks none was stored.

**Q26. How do you keep the Swagger docs from going stale?** · *Complexity: 3/5*
A test lists every route Express really has and compares it with the spec's paths, both ways. Adding a route without documenting it (or removing one and leaving its docs) fails `npm test`.

**Q27. Why GridFS instead of storing files on disk?** · *Complexity: 3/5*
Render's free disk is wiped on every restart and deploy, so files must live elsewhere; GridFS keeps them in MongoDB (chunks of 255 kB), backed up with the data, no extra service. Cloudinary/S3 aren't course tools. The trade-off is database space (Atlas free tier: 512 MB), hence 5 MB per file and 10 per card.

**Q28. How do you stop someone uploading malware named `invoice.pdf`?** · *Complexity: 3/5*
The type comes from the file's first bytes (`%PDF-`, the PNG and JPEG signatures, or valid UTF-8 text without control characters), never the name or the browser's Content-Type. Anything else is 415. The stored name gets the extension of the detected type, and downloads are always `attachment`, so nothing renders on our origin.

**Q29. Why is the permission check before Multer?** · *Complexity: 2/5*
Multer reads the whole upload into memory. Checking the role first means a viewer or stranger is refused before 5 MB is buffered: cheaper and harder to abuse.

**Q30. Two people tick different checklist items at the same moment. Why doesn't one tick disappear?** · *Complexity: 4/5*
Each tick is one update: `findOneAndUpdate({ _id, 'checklist._id': itemId }, { $set: { 'checklist.$.done': true } })`. MongoDB changes only that element. Loading the card, changing the array in JavaScript and saving would write back the whole array and erase the other person's change. A test fires both at once.

**Q31. How does the activity log work?** · *Complexity: 3/5*
Controllers call `announce()` after the write with a ready-made sentence ("Max moved 'Fix login' from To do to Doing"). An EventEmitter listener writes the Activity row and emits again so sockets can push it live. Sentences are built at change time, so the log stays readable after renames. Listeners are wrapped so a failed log write is logged and never breaks the request.

**Q32. Why keep a comment counter instead of counting?** · *Complexity: 2/5*
The board page shows every card's count; counting per card would be one query per card. `$inc` on create/delete is atomic, so ten simultaneous comments still count ten (tested).

**Q33. Why can owners delete any comment but not edit it?** · *Complexity: 2/5*
Moderation needs removal; editing would put words in someone else's mouth, and the author couldn't tell.

**Q34. How does the client refresh an expired access token?** · *Complexity: 4/5*
An Axios response interceptor sees 401 with code `TOKEN_EXPIRED`, calls `refreshSession()` (a shared promise, so ten failing requests trigger one refresh, wrapped in a Web Lock so other tabs wait), dispatches the new session to Redux and retries the original request once. If the refresh fails, it dispatches `sessionExpired`, which resets the store and shows "your session ended".

**Q35. Why does the app call `/api` on its own address instead of the API's?** · *Complexity: 4/5*
The React site and the API are on different `onrender.com` subdomains, which browsers treat as different sites (it's a public suffix). The refresh cookie would be third-party, and Safari blocks those. Vite's proxy (dev) and a Render rewrite (live) make `/api` same-origin, so the cookie is first-party and can be `SameSite=Strict`.

**Q36. What do `useActionState` and `useFormStatus` give you?** · *Complexity: 2/5*
`useActionState(action, initial)` runs an async function as the form's action, keeps whatever it returns (errors, typed values) and tracks pending. `useFormStatus` lets a child button know its form is submitting, so `SubmitButton` disables itself without props.

**Q37. Why lazy-load every page?** · *Complexity: 2/5*
Code splitting: the first visit downloads the shell and one page. The board page, the largest, is only fetched by people who open a board.

**Q38. Redux and Context are both used. How do you decide?** · *Complexity: 3/5*
Redux holds server data and anything several pages share, with devtools and testable reducers. Context holds UI services that are functions, not data: the screen-reader announcer and toasts. Putting them in Redux would mean non-serialisable values in the store.

**Q39. What stops `?next=https://evil.com` after login?** · *Complexity: 2/5*
`safeNext()` only accepts paths starting with a single `/` (not `//` or `/\`), without control characters; anything else goes to `/workspaces`. Unit-tested with the usual tricks.

**Q40. How did you make sure the colours are accessible?** · *Complexity: 2/5*
Every text/background pair the UI uses is listed next to the theme, and a test computes its WCAG contrast ratio (4.5:1 text, 3:1 borders and focus rings). Label colours are names mapped to tested pairs, so users can't pick unreadable combinations.

**Q41. How does a card move work, from key press to database?** · *Complexity: 4/5*
Alt + → on a focused card computes the target list and index. `useOptimistic` shows the card there immediately (inside a transition), and `POST /cards/:id/move {listId, index}` runs. The server works out a fractional position between the neighbours (rebalancing if the gap is too small), saves it with `version + 1`, and announces it. The response goes into Redux; when the transition ends, the optimistic copy disappears and the real state shows. On failure the toast explains and the card is back where it was.

**Q42. Two updates for the same card arrive out of order. What happens?** · *Complexity: 4/5*
Every card has a `version` that the server increments on each write. The reducer keeps whichever copy has the higher version, so the older event is ignored. Deleted ids go in a "deleted" set, so a late update can't resurrect a card.

**Q43. Why `useReducer` for the checklist editor?** · *Complexity: 2/5*
Several related pieces of state (draft, which item is being edited, its text, hide-done) change together on named events. A reducer makes those transitions explicit and testable without the DOM.

**Q44. How do you avoid re-rendering hundreds of cards?** · *Complexity: 3/5*
`CardTile` and `ListColumn` are `React.memo`; their callbacks come from `useCallback`, and filtering/grouping is `useMemo`. Entity adapters keep unchanged cards as the same objects, so only the changed tile re-renders.

**Q45. Why isn't the card dialog in the main bundle?** · *Complexity: 2/5*
It's `React.lazy`: the board appears first and the dialog's code loads the first time a card is opened.

**Q46. How do you authenticate a WebSocket?** · *Complexity: 3/5*
The client sends the access token in Socket.io's handshake `auth` payload (a function, so reconnections send the current token). A server middleware verifies it with the same JWT code as the REST API; an expired token is refused with `TOKEN_EXPIRED`, and the client refreshes and reconnects. Cookies aren't used, so there's no cross-site WebSocket hijacking risk.

**Q47. Why not let clients send changes over the socket?** · *Complexity: 3/5*
Validation, permissions, errors and tests already exist for REST. Writing over sockets would duplicate all of it. The socket is a one-way announcement channel: "write, then announce".

**Q48. The person who moved a card gets the answer from HTTP. How do they avoid getting the same change again from the socket?** · *Complexity: 3/5*
Axios sends `X-Socket-Id` with every request. The server broadcasts with `io.to(room).except(originSocketId)`. Their other tabs still get it, because each tab has its own socket.

**Q49. A user's Wi-Fi drops for a minute. What do they miss, and how do you recover?** · *Complexity: 4/5*
Socket.io doesn't replay missed messages. On reconnect the middleware rejoins the room and reloads the board over REST; version numbers make merging safe. Meanwhile the header shows "Reconnecting…", so they know the board may be stale.

**Q50. How would this scale to several servers?** · *Complexity: 5/5*
Rooms and presence live in one process's memory. With several instances, a broadcast from one wouldn't reach sockets on another: you'd need a Socket.io adapter (Redis or the MongoDB adapter) and shared presence, plus sticky sessions for polling transport. The free plan has one instance, and the Redis adapter isn't a course tool, so this is a documented limit.

**Q51. Someone is removed from a workspace while looking at a board. What happens?** · *Complexity: 4/5*
The members-changed event makes the socket layer find that user's sockets in that workspace's board rooms and remove them, then send `workspace:removed`. Their screen replaces the board with an explanation. Their REST calls would get 404 anyway; rejoining is refused because the join re-checks membership.

**Q52. Walk through "My urgent tasks".** · *Complexity: 4/5*
Find the user's workspaces, then one indexed query for their open assigned cards. A min-heap of size k, whose root is the least urgent card kept so far, takes each card: if it's more urgent than the root, it replaces it (O(log k)). At the end, pop everything and reverse: the k most urgent, in order, in O(n log k) instead of sorting all n.

**Q53. Why is the comparator "overdue, then due date, then priority"?** · *Complexity: 2/5*
Something late is the most pressing whatever its label; among the rest, the nearest deadline; priority breaks ties; card age makes the order stable. Cards without a date come after dated ones.

**Q54. How does the reminder job avoid sending the same email twice?** · *Complexity: 4/5*
Each card stores `reminderSentFor`, the due date it was reminded for. A card qualifies only if it's overdue and that field differs from its current due date. After sending, it's set with a conditional update (`{ _id, dueDate }`), so if the date changed meanwhile, the new date still gets a reminder. Running twice finds nothing to do.

**Q55. Render's free plan sleeps. What happens to the timer?** · *Complexity: 3/5*
It stops while the process is asleep. The job doesn't depend on running at exact times: the first run after waking (5 s after start-up) finds everything that became overdue meanwhile. A real scheduler or an external cron hitting an endpoint would make reminders punctual.

**Q56. How is `/ops` protected?** · *Complexity: 3/5*
express-basic-auth with a custom authorizer using `safeCompare` (constant time) for both user and password (combined with `&` so both always run). Failures count toward the same lockout as logins. It's a 404 unless both environment variables are set, and served with `Cache-Control: no-store`.

**Q57. How do you keep the Postman collection honest?** · *Complexity: 3/5*
It's built by a script, not edited by hand. A unit test turns each request into `METHOD /path/{param}` and checks it exists in the OpenAPI spec, which another test checks against Express's real routes. A third test fails if the committed JSON is out of date.

**Q58. Why keep a "has session" flag in localStorage when you said tokens must never go there?** · *Complexity: 3/5*
The flag is not a credential: it's `'1'` or nothing. Stealing it gives an attacker nothing, because the refresh token is still in an httpOnly cookie and the access token in memory. It only stops first-time visitors from making a refresh request that is certain to fail (and log an error). If storage is blocked, the app falls back to trying the refresh.

*(More questions are added as each phase is built.)*
