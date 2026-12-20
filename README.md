# TaskSync

**A real-time team task board built with the MERN stack: React 19, Redux Toolkit, Node.js, Express, MongoDB and Socket.io.**

Create a workspace, invite your team as owners, members or viewers, and organise work on boards of lists and cards. When anyone creates, moves or comments on a card, everyone on the board sees it instantly, along with who else is viewing. Overdue cards email their assignees automatically.

> 🚧 **Status: planning complete, build starting.** The live demo, screenshots and demo logins are added once the app is deployed.

**Live demo:** *coming soon (Render)* · **API docs (Swagger):** *coming soon*

## Features (planned)
- **Accounts and roles:** sign up and log in (JWT); every workspace has owners, members and viewers, and permissions are enforced on the server, not just hidden in the UI
- **Invites by email:** owners invite teammates with a role; the link works even for people who don't have an account yet
- **Boards, lists and cards:** create, edit and reorder with keyboard-friendly move controls
- **Rich cards:** description, assignees, labels, due date, priority, checklist, comments and file attachments
- **Live collaboration:** card changes, comments and "who's viewing" update instantly for everyone on the board (Socket.io rooms)
- **Activity log:** every change recorded per board
- **My urgent tasks:** your most urgent cards across all boards, ranked with a priority queue
- **Overdue reminders:** a background job emails assignees when cards are past due

## Tech stack
- **Frontend:** React 19, Vite, React Router, Redux Toolkit + a custom socket middleware, Axios, styled-components
- **Backend:** Node.js, Express (REST, MVC), Mongoose, MongoDB Atlas, JWT, bcrypt, express-validator, Multer (GridFS), Nodemailer, Winston, Swagger
- **Real-time:** Socket.io (server and client)
- **Testing:** Node's built-in test runner, Postman
- **Deploy:** Render (static site + web service)

## Demo logins
*Added after deployment.*

## Run it locally
Needs Node 22+ and MongoDB running locally.

```bash
cd server
npm install
npm run dev        # API on http://localhost:4000 (no .env needed for development)
npm test           # all tests (uses the local tasksync-test database)
```

In a second terminal:

```bash
cd client
npm install
npm run dev        # http://localhost:5173 (proxies /api and /socket.io to the API)
npm test           # client tests (reducers, helpers, colour contrast)
```

Settings are documented in `server/.env.example` and `client/.env.example`.

## Author
Neeraj Nagala (portfolio project 5).
