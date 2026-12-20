# TaskSync

**A real-time team task board built with the MERN stack: React 19, Redux Toolkit, Node.js, Express, MongoDB and Socket.io.**

Create a workspace, invite your team as owners, members or viewers, and organise work on boards of lists and cards. When anyone creates, moves or comments on a card, everyone on the board sees it instantly, along with who else is viewing. Overdue cards email their assignees automatically.

**Live demo:** https://tasksync-scd4.onrender.com · **API docs (Swagger):** https://tasksync-api-t1i8.onrender.com/api-docs

> The free server sleeps after 15 minutes without visitors: the first request can take up to a minute while it wakes.

![The board: lists, cards with labels, priorities, due dates, checklists and assignees](docs/screenshots/board.jpg)

## Try it
Log in with a demo account (every login shows a different role):

| Role | Email | Password | What you can do |
|---|---|---|---|
| Owner | `owner@tasksync.demo` | `Owner#Demo2026` | Everything, including members, invites and deleting boards |
| Member | `member@tasksync.demo` | `Member#Demo2026` | Create, edit, move and comment |
| Viewer | `viewer@tasksync.demo` | `Viewer#Demo2026` | Look only: the server refuses changes |

Open the same board as two different users (for example one in a private window) to watch changes appear live.

## Features
- **Accounts and roles:** JWT access tokens kept in memory and a rotating refresh token in an httpOnly cookie, with theft detection. Owner, member and viewer permissions are **enforced on the server**; the UI only hides what you can't do.
- **Invites:** owners invite by email with a role; the link works even for people without an account yet.
- **Boards, lists and cards:** reorder with buttons or **Alt + arrow keys** (announced to screen readers). Positions are fractional, so a move usually writes one document.
- **Rich cards:** description, assignees, labels, due date, priority, checklist, comments and file attachments (stored in MongoDB GridFS, checked by their real file type).
- **Live collaboration:** Socket.io rooms per board push every change, comment and activity row, plus "who's viewing". Removed members are disconnected from the board instantly.
- **Optimistic moves:** cards move immediately (React 19 `useOptimistic`) and roll back by themselves if the server says no.
- **Activity log** per board.
- **My urgent tasks:** your most urgent open cards across all boards, ranked on the server with a **min-heap** (top k in O(n log k)).
- **Overdue reminders:** a background job on Node timers emails each assignee one digest, once per due date, and catches up after the free server sleeps.
- **Fast and accessible:** Lighthouse 100 in all four categories on mobile and desktop. WCAG AA colour contrast checked by tests, a visible focus ring, native `<dialog>` modals, works from 360 px phones to wide screens.

| Card details | Activity | My urgent tasks |
|---|---|---|
| ![Card dialog](docs/screenshots/card.jpg) | ![Activity panel](docs/screenshots/activity.jpg) | ![Urgent tasks](docs/screenshots/urgent.jpg) |

## Tech stack
- **Frontend:** React 19 (`useActionState`, `useFormStatus`, `useOptimistic`, lazy routes), Vite, React Router, Redux Toolkit with a custom Socket.io middleware, Axios (token refresh interceptor), styled-components
- **Backend:** Node.js, Express 5 (REST, MVC), Mongoose, MongoDB Atlas, JWT, bcrypt, express-validator, Multer + GridFS, Nodemailer, Winston, Swagger UI, express-basic-auth
- **Real-time:** Socket.io server and client (JWT handshake, rooms, presence)
- **Testing:** Node's built-in test runner: 115 server tests (including two-client Socket.io tests) and 74 client tests; Postman collection in `server/docs/postman/`
- **Deploy:** Render (API web service + static site), one `render.yaml`

## How it works (short)
- **REST for commands, Socket.io for broadcasting.** Every change goes through the REST API (validation, permissions, database), then is announced on Node's EventEmitter. One listener writes the activity log, another broadcasts to the board's room, skipping the tab that made the change.
- **Out-of-order events are safe:** every card and list carries a version number; the client keeps whichever copy is newer.
- **Cookies stay first-party:** the React site calls `/api` on its own address (Vite proxy locally, a Render rewrite live), so the refresh cookie can be `SameSite=Strict`.

More detail: [INTERVIEW_GUIDE.md](INTERVIEW_GUIDE.md) (design decisions, problems solved) and [TESTING.md](TESTING.md).

## Run it locally
Needs Node 22+ and MongoDB running locally.

```bash
cd server
npm install
npm run seed       # demo data in the local tasksync-dev database (asks first)
npm run dev        # API on http://localhost:4000 (no .env needed for development)
npm test           # all server tests (uses the local tasksync-test database)
```

In a second terminal:

```bash
cd client
npm install
npm run dev        # http://localhost:5173 (proxies /api and /socket.io to the API)
npm test           # client tests
```

Settings are documented in `server/.env.example` and `client/.env.example`. In development, emails go to Ethereal (a preview link appears in the server log); demo addresses are never emailed.

## Author
Neeraj Nagala (portfolio project 5).
