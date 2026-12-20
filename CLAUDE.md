# Instructions for Claude Code (Portfolio Project 5: TaskSync)

**At the start of every session, read `PROGRESS.md`, then `PROJECT_SPEC.md`.** PROGRESS has the current phase, every decision, the open questions and what's next. PROJECT_SPEC has the full specification: the owner's original brief (Part A) plus the agreed changes (Part B), which win where they differ. Update PROGRESS at the end of every phase and whenever a decision is made.

**First session after planning:** the owner hasn't yet answered the 4 planning questions in PROGRESS → "Open questions". Ask them (they're short), record the answers in PROGRESS and PROJECT_SPEC Part B, and only then start Phase 1.

## Project rules (set by the owner, apply to every phase)
1. **Course tech only** (source: `../Coding Ninjas - What I Learned.pdf`). About 5–10% flexibility. If anything outside it seems needed, **stop and ask first**.
   - **Frontend:** React 19, ReactDOM, JSX, Vite, hooks (incl. useMemo, useCallback, React.memo, lazy, useReducer, useContext, useRef), React 19 features (useActionState, useOptimistic, useFormStatus), react-router-dom, Redux, react-redux, Redux Toolkit, Redux middleware, Context API, styled-components, classnames, Axios.
   - **Backend:** Node.js, npm, nodemon, ES modules, core modules (fs, path, http, events, readline), Express, express-validator, Multer, jsonwebtoken, bcrypt, cors, cookie-parser, express-basic-auth, Winston, custom error classes, swagger-ui-express, dotenv, Nodemailer, Socket.io (server and client), MongoDB, the MongoDB Node driver, Mongoose, Atlas.
   - **Testing and tools:** Node's test runner (`node:test`, `node:assert`), Postman, Git/GitHub, Render.
   - **Not allowed:** TypeScript, Next.js or any other framework, SQL databases, Redis (including the Socket.io Redis adapter), Firebase, GraphQL, helmet, express-rate-limit, csurf, swagger-jsdoc, node-cron or any scheduler library, drag-and-drop libraries, UI kits (MUI, Chakra, Tailwind…), test libraries (Jest, Vitest, Mocha, Chai, supertest, React Testing Library, mongodb-memory-server…), lodash, Cloudinary/S3, GitHub Pages.
   - When a course tool and a new tool both fit, **use the course tool**.
   - **Apply the course fully** (owner, Project 4): "whatever we learned in the course should be applied to the project." Where a course skill fits naturally, use it (see PROJECT_SPEC Part B §3).
2. **Function declarations**, not arrow functions, everywhere: React components, hooks' callbacks, event handlers, reducers, thunks, route handlers, middleware, controllers, Mongoose hooks, array callbacks. `function CardItem({ card }) {…}`, `cards.filter(function isOpen(card) { return !card.archived; })`, `useEffect(function subscribe() {…}, [boardId])`. Class methods are fine.
3. **Explain after each phase** in plain, non-technical words: what was built, why, and one thing the owner can change to understand it.
4. **Comment decisions in code**: a short "why" wherever a design choice is made.
5. **INTERVIEW_GUIDE.md is written alongside the code**: the 11 sections from `../Project Interview Guide Checklist for every project.pdf`, adapted to this project. Log real problems in §10 as they happen. Add every genuinely relevant question to §11 (at least 30–40) and rate each one's complexity out of 5:
   - 1: recall
   - 2: explain a choice
   - 3: how it works, plus a trade-off
   - 4: deeper mechanics or a debugging story
   - 5: design under constraints or scaling
6. **README.md is for recruiters**: what it does, tech stack, screenshots, live link, demo logins, how to run.
7. **Commit after every working phase** with a clear message. **Push policy (owner, same as Project 4):** all phases are built and committed locally; nothing is pushed until the owner has reviewed and tested the project. Then the public repo `Portfolio-Project-5` is created and pushed, both apps are deployed on Render with Atlas, and the checkpoint branch `v1-live` is created.
8. **Autonomy:** complete the build phases without stopping. Ask only when the owner is genuinely needed (a decision outside the spec, an account or login, a push). Accounts (Atlas, Brevo, Render) already exist from Project 4 and are only needed at deploy time.

## Fixed decisions (don't revisit without asking)
- One repo, two apps: `server/` (Express REST API + Socket.io) and `client/` (React + Vite). Deployed as two Render services from one `render.yaml`: a web service (API) and a static site (React).
- REST for commands, Socket.io for broadcasting changes. The server is the source of truth; the client never trusts its own optimistic state over the server's answer.
- Permissions are enforced **on the server** (a role Map per workspace); the UI only hides what the role can't do.
- Development and tests use the **local** MongoDB (`tasksync-dev`, `tasksync-test`); production uses Atlas. Tests never touch production.
- Secrets only in `.env` files (never committed); `.env.example` documents every variable. The config module validates them at start-up.
- Pure logic (positions, heap, permissions, pagination, query building, reminder selection, Redux reducers/selectors) has no Express, Mongoose, DOM or network calls, so `node:test` can test it directly.
- Never log passwords, tokens, cookies or attachment contents.
- Git identity: "Neeraj Nagala" with the GitHub noreply email (`285276624+neerajnagala40-Hash@users.noreply.github.com`), set locally in this repo; never the personal email.

## Lessons carried over from Projects 1–4
- Check every colour against every background it sits on (WCAG AA 4.5:1 text, 3:1 borders/graphics). One visible focus style. Test at 360 / 768 / 1024 / 1440 px and keyboard-only. Run Lighthouse on the live site.
- External services fail (database, email, socket): every call needs a timeout, clear errors and logging; the app must start and say what's wrong rather than hang.
- Before deploying, rehearse Render's build from a **fresh clone** (only committed files exist there). Keep test screenshots out of the repo; README screenshots go in `docs/screenshots/`.
- Serve a Content Security Policy and check every page under it before deploying (styled-components needs `style-src 'unsafe-inline'`: P3's trade-off).
- **Test the deployed configuration too**, not only the local one. Project 4 found two bugs only on the live site: Render puts **3 proxies** in front of the app (`trust proxy` must be 3, or the rate limiter sees the wrong IP), and seeded demo addresses must never be emailed (Brevo bounces).
- Render's free plan sleeps after 15 minutes: timers stop while asleep (affects the overdue-reminder job; see PROJECT_SPEC B-Q3).
- Screenshots shared in chat can leak secrets: passwords are typed with `read -s`, never pasted into chat.
- When a check needs a password on a public site, do it on `localhost` instead (Claude only types test passwords on localhost).

## Commands (filled in during Phase 1)
- `npm run dev` (in `server/` and `client/`): dev servers
- `npm test`: all tests (needs local MongoDB); `npm run test:unit`: pure-logic tests only (used by Render's build)
- `npm run seed`: demo data in `tasksync-dev`
- `npm start` (server): production start; `npm run build` (client): production build
