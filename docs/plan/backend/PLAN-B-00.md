# PLAN-B-00 — Tsumugi Backend Master Plan (Session-Scoped Demo Backend)

## Plan status

**Revision:** 2 — implemented (see section 14)
**Status:** Implemented on `backend-dev`: all B and F phases are done.
**Branch:** `backend-dev`
**Scope:** A small Express API in `Server/` that lets the existing `client/` app run the full path **register → log in → use the workspace → log out**, with working **Create / Read / Update / Delete** on workspace records.
**Related plans:** [PLAN-A-03](../frontend/PLAN-A-03.md) auth pages · [PLAN-A-04](../frontend/PLAN-A-04.md) workspace · [PLAN-A-04L](../frontend/PLAN-A-04L.md) session-only store · [PLAN-A-05](../frontend/PLAN-A-05.md) UX
**Source specification:** [PROJECT-SPECS.md](../../../PROJECT-SPECS.md)

## 1. Goal and non-goals

### Goal

Demonstrate that Tsumugi works as a real client/server app, not only as a static demo:

1. A visitor registers an account and logs in against the server.
2. The workspace loads its data from the server.
3. The person can create, read, update, and delete **projects** and **tasks**, and read and update their **account**.
4. Everything is held **in memory, per browser session**. Refreshing the page starts a fresh session with empty data, and the app still works from the start.

### Non-goals (explicitly out of scope)

- Deployment, hosting, HTTPS, Docker, CI, environment management beyond a port number.
- A database, files on disk, or any persistence across a refresh or a server restart.
- Email sending, verification, password reset, account lockout, rate limiting per account.
- File uploads (the Library's "Add file" stays preview-only; file records are seeded and read-only, see section 6).
- Team workspaces, sharing, roles, or multi-user collaboration. The individual workspace has no team concepts (see [CONTEXT.md](../../../CONTEXT.md)).
- Production-grade security (see section 9 for what is done anyway and what is knowingly skipped).
- Every feature of the UI. Records the UI shows but the demo does not need to change (requirements, changes, milestones, files) are served **read-only from seed data** so the pages keep rendering.

"Works" here means *demonstrable*: each CRUD operation can be shown end to end from the UI, and the rest of the UI keeps behaving as it does today.

## 2. Current state (audit)

| Area | Today | Consequence for this plan |
|---|---|---|
| `Server/` | `package.json` (Express `5.3.0`, nodemon, CommonJS) and a single `server.js` listening on **8000** with `GET /`, a hard-coded `POST /login` (`admin` / `password`), and `POST /greetings` (class-activity leftovers) | Keep the stack. Remove the hard-coded `/login`; leave `/` and `/greetings` until the owner says otherwise (open question Q4) |
| `client/` | Vite + React 19, history-API router, no `fetch` calls anywhere, no auth state | Needs an API client, an auth/session provider, and a route guard |
| Auth pages | `AuthPage.jsx` renders forms that open a **Preview** dialog; "Continue as demo user" navigates to `/home`. Presentation states (`errors`, `invalid`, `exists`, …) are driven by `?state=` through `usePreviewState` | Wire real submits to the API; map real API errors onto the existing banners and field errors |
| Workspace data | `data/fixtures.js` (static) merged with `data/store.js` (session-only additions and edits with Undo). Selectors in `data/selectors.js` read `data()` | Keep selectors and components. Change only where `data()` gets its records |
| Password rules shown in UI | At least 12 characters, upper and lower case, a number or symbol (`forms.jsx`) | Server enforces the same rules so the two never disagree |
| Known UI gaps | No delete or Edit for tasks, no project edit or delete, Account is "preview only" (listed in CONTEXT.md) | Section 8 adds the minimum UI needed so Update and Delete are demonstrable |

## 3. Key decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | **In-memory store, sandboxed per session.** The client calls `POST /api/sessions` on load and holds the returned session id **in memory only** (not `localStorage`, not a cookie). | Exactly matches "saved by session; refresh resets everything but still works". A refresh loses the id, so the next load gets a brand new empty sandbox. No cleanup logic is needed on the client |
| D2 | **Accounts live inside the session sandbox.** Register and login only see accounts created in the same session. | Same reason. It also means two people (or two tabs) cannot collide on an email address |
| D3 | **Authentication = a logged-in user recorded on the session**, identified by one header: `X-Session-Id`. No separate token, no JWT. | Smallest thing that is honest about "login". One header, one concept |
| D4 | **Passwords are hashed** with Node's built-in `crypto.scrypt` and a per-user salt; compared with `crypto.timingSafeEqual`. Plain-text passwords are never stored or logged. | Zero dependencies, and the habit is right even for a demo |
| D5 | **JSON over REST under `/api`**, one consistent error shape (section 5.2). | Predictable for the client and easy to test |
| D6 | **No new runtime dependencies.** Express 5 plus Node built-ins (`crypto`, `node:test`, global `fetch`). Hand-written validators. | Keeps install and review small |
| D7 | **Vite dev proxy** forwards `/api` to `http://localhost:8000`, so the browser sees one origin and no CORS code is needed. | One line in `client/vite.config.js` instead of CORS middleware and credential rules |
| D8 | **One snapshot endpoint** (`GET /api/workspace`) returns every record the workspace screens need, in the same shape as today's fixtures. Writes go to per-record endpoints. | The existing selectors keep working unchanged. Much less frontend rewrite than converting every page to its own fetch |
| D9 | **A new account is seeded** with a small starter workspace (two projects with milestones, tasks, requirements, files, and changes copied from today's fixtures) so the first screen is not empty. A "Start empty" choice is **not** offered. | The demo is more convincing with content, and CRUD is visible immediately (open question Q2) |
| D10 | **Authorization by ownership.** Every record carries the `userId` of its owner; a request for another user's record answers `404`. | Cheap, and shows the pattern even though one session rarely has two accounts |

## 4. Architecture

```
Browser (client/, Vite :5173)
  └─ src/lib/api.js  ── fetch('/api/...', { headers: { 'X-Session-Id': <memory only> } })
         │   (Vite dev proxy: /api → http://localhost:8000)
         ▼
Server/ (Express 5, :8000)
  server.js            starts the app on PORT (default 8000)
  src/app.js           createApp(): JSON parser, routes, 404, error handler (importable by tests)
  src/store/sessions.js  Map<sessionId, Sandbox>, TTL sweep, size caps
  src/store/seed.js    starter workspace copied from the client's fixtures
  └─ Sandbox = { id, createdAt, lastSeenAt, userId|null, users[], projects[], milestones[], tasks[], requirements[], files[], changes[] }
```

### 4.1 Proposed file layout (all under `Server/`)

| Path | Responsibility |
|---|---|
| `server.js` | Entry point. Reads `PORT`, calls `createApp()`, listens. Keeps the existing `/` and `/greetings` handlers until Q4 is answered |
| `src/app.js` | `createApp()` builds and returns the Express app (no `listen`), so tests can start it on a random port |
| `src/config.js` | Constants: port, body limit (100 kb), session idle TTL (2 h), max sessions (500), max records per session (500) |
| `src/lib/password.js` | `hashPassword`, `verifyPassword` (scrypt) |
| `src/lib/ids.js` | `newSessionId()` (128-bit random, hex), `newRecordId(prefix)` |
| `src/lib/validate.js` | Small validators and the password-rule check (mirrors `passwordRules` in `forms.jsx`) |
| `src/lib/errors.js` | `ApiError(status, code, message, fields)` and the error-handler middleware |
| `src/store/sessions.js` | Create, get, touch, delete, and sweep sandboxes |
| `src/store/seed.js` | `seedWorkspace(userId)` returns the starter records, with fresh ids per user |
| `src/middleware/session.js` | Reads `X-Session-Id`, attaches `req.sandbox`; `401 SESSION_REQUIRED` / `410 SESSION_EXPIRED` |
| `src/middleware/requireUser.js` | Requires `req.sandbox.userId`; attaches `req.user`; `401 AUTH_REQUIRED` |
| `src/routes/health.js` | `GET /api/health` |
| `src/routes/sessions.js` | `POST /api/sessions`, `DELETE /api/sessions/current` |
| `src/routes/auth.js` | register, login, logout, me, demo |
| `src/routes/account.js` | read, update, delete the account |
| `src/routes/workspace.js` | `GET /api/workspace` snapshot |
| `src/routes/projects.js` | project CRUD |
| `src/routes/tasks.js` | task CRUD |
| `test/api.test.js` | End-to-end smoke test with `node:test` and global `fetch` (section 10) |

The folder is named `Server/` (capital S) in the repository; the plan keeps that spelling.

## 5. API contract

Base path `/api`. All bodies are JSON. Every route except `POST /api/sessions` and `GET /api/health` needs the `X-Session-Id` header. Routes marked **auth** additionally need a logged-in user.

### 5.1 Endpoints

| Method and path | Auth | Purpose | Success | Main errors |
|---|---|---|---|---|
| `GET /api/health` | none | Liveness check | `200 { ok: true }` | — |
| `POST /api/sessions` | none | Create a new empty sandbox | `201 { sessionId }` | `503 SERVER_BUSY` (session cap reached) |
| `DELETE /api/sessions/current` | session | Discard the sandbox (used by "Reset demo") | `204` | `410` |
| `POST /api/auth/register` | session | Create an account in this sandbox, **log it in**, seed its workspace | `201 { user }` | `400 VALIDATION_FAILED`, `409 EMAIL_TAKEN` |
| `POST /api/auth/login` | session | Check credentials | `200 { user }` | `400 VALIDATION_FAILED`, `401 INVALID_CREDENTIALS` |
| `POST /api/auth/logout` | session | Clear the logged-in user (sandbox and accounts stay) | `204` | — |
| `GET /api/auth/me` | auth | Current user | `200 { user }` | `401 AUTH_REQUIRED` |
| `POST /api/auth/demo` | session | Create-and-log-in a seeded demo user (backs "Continue as demo user") | `200 { user }` | — |
| `GET /api/account` | auth | Read profile | `200 { user }` | `401` |
| `PATCH /api/account` | auth | Update `name` and/or `email` | `200 { user }` | `400`, `409 EMAIL_TAKEN` |
| `DELETE /api/account` | auth | Delete the user **and all of their records**; logs out | `204` | `401` |
| `GET /api/workspace` | auth | Snapshot: `{ projects, milestones, tasks, requirements, files, changes }` for this user | `200` | `401` |
| `GET /api/projects` | auth | List projects | `200 { projects }` | `401` |
| `POST /api/projects` | auth | **Create** a project (optionally with starter milestones and tasks, as the template picker does) | `201 { project }` | `400` |
| `GET /api/projects/:id` | auth | **Read** one project | `200 { project }` | `404 NOT_FOUND` |
| `PATCH /api/projects/:id` | auth | **Update** named fields | `200 { project }` | `400`, `404` |
| `DELETE /api/projects/:id` | auth | **Delete** a project and cascade to its milestones, tasks, requirements, files, and changes | `204` | `404` |
| `GET /api/tasks` | auth | List tasks (`?projectId=`, `?status=` filters) | `200 { tasks }` | `401` |
| `POST /api/tasks` | auth | **Create** a task | `201 { task }` | `400`, `404` (unknown `projectId`) |
| `GET /api/tasks/:id` | auth | **Read** one task | `200 { task }` | `404` |
| `PATCH /api/tasks/:id` | auth | **Update** named fields (status, due, priority, blocked, title, notes, subtasks) | `200 { task }` | `400`, `404` |
| `DELETE /api/tasks/:id` | auth | **Delete** a task | `204` | `404` |

`PUT` is not used; `PATCH` with a partial body is enough and matches how the UI changes one field at a time.

### 5.2 Conventions

- **Error shape:** `{ "error": { "code": "VALIDATION_FAILED", "message": "Check the highlighted fields.", "fields": { "email": "Enter an email address like name@example.com." } } }`. `fields` appears only for validation errors, keyed by input `name` (`name`, `email`, `password`, `passwordConfirmation`, `agreement` for register).
- **Status codes:** `200` read/update, `201` create, `204` delete/logout, `400` validation, `401` not signed in, `404` missing or not yours, `409` conflict, `410` expired session, `413` body too large, `503` capacity.
- **Unknown fields** in a request body are ignored; **server-owned fields** (`id`, `userId`, `createdAt`, `updatedAt`) cannot be set by the client.
- **Login errors never say which half was wrong** (`INVALID_CREDENTIALS` for an unknown email and a wrong password alike).
- **Emails** are compared case-insensitively and stored trimmed and lower-cased.
- **Ids** are server-generated strings. Seeded records keep readable ids (for example `project-garden`) *per user copy* so existing routes such as `/projects/project-garden` still work for the seeded demo.
- **Never logged or returned:** passwords, hashes, salts.

### 5.3 Data shapes

Shapes deliberately match `client/src/pages/workspace/data/fixtures.js` so selectors and components keep working.

| Record | Fields |
|---|---|
| **User** (returned) | `id`, `name`, `email`, `createdAt` |
| **User** (stored, server only) | the above plus `passwordHash`, `salt` |
| **Project** | `id`, `name`, `category`, `kind`, `status`, `tone`, `tags[]`, `description`, `objective`, `start`, `end`, `phases[]`, `phaseIndex`, `updatedAt`, `lastOpenedAt` |
| **Task** | `id`, `projectId`, `milestoneId`, `title`, `notes`, `status` (`To do`/`Doing`/`Done`), `priority` (`normal`/`high`), `due`, `blocked`, `subtasks[{ text, done }]`, `requirementIds[]`, `fileIds[]`, `changeIds[]` |
| **Milestone, Requirement, File, Change** | As in the fixtures. **Read-only** in this plan (served by the snapshot; no write routes) |

### 5.4 Validation rules (server side)

| Field | Rule |
|---|---|
| `name` (user) | Required, trimmed, 1–80 characters |
| `email` | Required, simple `name@host.tld` pattern, at most 254 characters |
| `password` (register) | At least 12 characters, has upper and lower case, has a number or symbol (same as the UI list) |
| `passwordConfirmation` | Must equal `password` |
| `agreement` | Must be `true` (Terms accepted) |
| Project `name` | Required, 1–80 characters. `status` one of the existing project status labels. `tone` one of the existing tones. Dates are `YYYY-MM-DD` and `end` is not before `start` |
| Task `title` | Required, 1–200 characters. `status` and `priority` from the lists above. `due` is `YYYY-MM-DD` or `null`. `projectId` must be one of the user's projects |
| Limits | At most 100 projects and 500 tasks per user; further creates answer `409 LIMIT_REACHED` |

## 6. Records that are read-only in this plan

Milestones, requirements, files (including Markdown documents), and changes are **seeded per user and returned by the snapshot**, but have no create/update/delete routes. This keeps Home, Library, Specs, Files, History, Insights, and the timeline rendering exactly as today without widening the backend. Two consequences:

- Creating a project from a template (`NewProjectDialog`) sends the template's starter milestones and tasks in the same `POST /api/projects` body; the server stores them with the project. This is the only way milestones get created.
- Deleting a project cascades to every related read-only record so nothing orphaned remains.

If time remains after the required scope, **milestones** and **requirements** are the natural next CRUD candidates (a follow-up plan, not this one).

## 7. Backend phases

Each phase is independently runnable and ends with a manual check. Phases may be written up as separate plans (`PLAN-B-01` … `PLAN-B-04`) before implementation if the owner wants more detail, following the same pattern as PLAN-A-04A to 04L.

| Phase | Plan doc (if split) | Work | Done when |
|---|---|---|---|
| **B1 — Foundation** | PLAN-B-01 | `src/app.js`, `src/config.js`, error handler, JSON body limit, `GET /api/health`, `npm start` and `npm run dev` still work, remove hard-coded `/login` | `curl /api/health` → `{ ok: true }`; unknown route → JSON `404`; malformed JSON → JSON `400` |
| **B2 — Sessions and auth** | PLAN-B-02 | `store/sessions.js` (create, get, touch, sweep, caps), `session` and `requireUser` middleware, `lib/password.js`, `lib/validate.js`, auth routes (register, login, logout, me, demo) | Register → `me` works; wrong password → `401`; duplicate email → `409`; a different session id cannot see the account; sandbox expires after TTL |
| **B3 — Workspace read** | PLAN-B-03 | `store/seed.js`, `GET /api/workspace` and the list/get routes | A fresh registration returns seeded data; two users in one session see only their own |
| **B4 — Projects and tasks CRUD** | PLAN-B-03 | Create/update/delete for projects (with cascade) and tasks, validators, limits, ownership checks | Every row in section 5.1 for projects and tasks behaves as specified, including the `400`, `404`, and `409` cases |
| **B5 — Account** | PLAN-B-03 | `GET/PATCH/DELETE /api/account` | Update name and email; duplicate email → `409`; delete removes the user and every owned record |
| **B6 — Automated smoke test** | PLAN-B-01 | `test/api.test.js` with `node:test`; `npm test` script | One command runs the whole demo path (section 10) against a server on a random port and passes |

## 8. Frontend integration phases

The frontend change is deliberately **thin**: add an API layer and auth state, then point the existing store at the server. Components, selectors, motion, and styling are untouched except where noted.

| Phase | Plan doc (if split) | Work | Files touched (planned) | Done when |
|---|---|---|---|---|
| **F1 — API client and session** | PLAN-B-04 | `lib/api.js`: `request(method, path, body)` adds `X-Session-Id`, parses the error shape into `{ code, message, fields }`, throws on non-2xx. A small `SessionProvider` creates the session on first load and holds the id in a module variable (memory only). Add the Vite `/api` proxy (D7). | new `client/src/lib/api.js`, new `client/src/app/session.jsx` (or similar), `client/vite.config.js`, `client/src/main.jsx` | The page loads, `POST /api/sessions` succeeds, and refreshing produces a different id |
| **F2 — Register and login wiring** | PLAN-B-04 | Replace the Preview dialog with real submits in `AuthPage.jsx`: read the form fields, call the API, show field errors from `error.fields`, show the existing banners for `INVALID_CREDENTIALS` (`invalid`) and `EMAIL_TAKEN` (`exists`), navigate to `/home` on success. Keep the `?state=` presentation states available behind the existing dev switch. Forgot/reset password stay preview-only. "Continue as demo user" calls `POST /api/auth/demo` | `client/src/pages/auth/AuthPage.jsx`, `client/src/components/forms/forms.jsx` (controlled field values if needed) | A new person can register, land on Home, log out, log back in; bad credentials show the right banner |
| **F3 — Route guard and logout** | PLAN-B-04 | Workspace routes require a user: if there is no logged-in user, redirect to `/login`. Add a **Log out** item to the account menu. Landing "Explore the demo" links go through the demo login. | `client/src/App.jsx`, `client/src/pages/workspace/WorkspaceApp.jsx`, account menu in `WorkspaceShell.jsx` | Opening `/home` after a refresh sends the person to `/login`; Log out returns to the landing page |
| **F4 — Server-backed workspace data** | PLAN-B-04 | `data/store.js` loads the snapshot once after login and uses it in place of `base` from `fixtures.js`. Keep its public functions (`data()`, `addTask`, `addProject`, `changeTask`, `undoLast`, `resetSession`) so callers do not change. Show the existing loading and error states while the snapshot loads | `client/src/pages/workspace/data/store.js`, `WorkspaceProvider.jsx`, `components/states.jsx` | Home, Projects, Tasks, Library, Insights render from server data |
| **F5 — Writes through the API** | PLAN-B-04 | `changeTask` → `PATCH /api/tasks/:id`, `addTask` (Quick add) → `POST /api/tasks`, `addProject` (templates) → `POST /api/projects`. Optimistic update with the existing Undo; on failure roll back and show an error toast. **Undo** becomes a reverse `PATCH`. | `data/store.js`, `data/actions.js`, `quickadd/QuickAdd.jsx`, `quickadd/NewProjectDialog.jsx` | Status changes, due dates, Quick add, and template projects still behave as today and now survive navigation (not refresh) |
| **F6 — The missing Update and Delete UI** | PLAN-B-04 | Add only what the demo needs to show **U** and **D**: a task row menu (Edit title and notes, Delete with a confirm), project Edit (name, description, status) and Delete with a confirm that states what will be removed, and Account name/email Save and Delete account. Keep wording specific and the 24px target and 12px text rules. | `pages/workspace/pages/TasksPage.jsx`, `ProjectPage.jsx`, `ProjectsPage.jsx`, `AccountPage.jsx`, `components/records.jsx`, new small edit dialogs under `quickadd/` or `components/` | Each of the four CRUD verbs can be performed on a project and a task from the UI |
| **F7 — Honest labelling** | PLAN-B-04 | Replace "Preview" / "Nothing is saved" wording on the actions that are now real; keep it on the ones that are not (file upload, forgot password). Update the Account "Reset demo" to call `DELETE /api/sessions/current` then start a new session. | affected pages, `PreviewDialog` call sites | No screen claims something is unsaved when it is saved, or saved when it is not |

## 9. Security notes (demo level, stated honestly)

Done anyway because it costs almost nothing:

- Passwords hashed with scrypt and salted; compared in constant time; never logged or returned.
- Session ids are 128-bit random; ids are not reusable after expiry or deletion.
- Request body limit (100 kb), per-session and global caps, idle expiry, and a sweep so memory cannot grow without bound.
- Ownership checks on every record; uniform `INVALID_CREDENTIALS` message; no stack traces in error responses.
- Server-owned fields cannot be set by clients; all input is validated and trimmed; React escapes output on the client.

Knowingly **not** done (because it is a session-scoped demo, and the UI and docs must not imply otherwise):

- The session id is a bearer secret in a header over plain HTTP on localhost; there is no TLS, CSRF protection, rate limiting, lockout, or password-reset flow.
- Nothing survives a refresh or a server restart; there is no backup or audit trail.
- The legal pages describe the **product**; this demo backend should not be presented as storing real personal data. The register page keeps its "demo only — don't enter a real password" hint.

## 10. Verification plan

**Automated (B6).** `npm test` in `Server/` starts the app on a random port and runs, in order:

1. `POST /api/sessions` → id; `GET /api/auth/me` without login → `401`.
2. Register with weak password → `400` with `fields.password`; with valid input → `201`; duplicate email → `409`; login wrong password → `401`; login right → `200`.
3. `GET /api/workspace` → seeded records present.
4. **Projects:** create → read → patch → list shows change → delete → read is `404`; deleting a project removes its tasks.
5. **Tasks:** create (bad `projectId` → `404`) → read → patch status/due → delete.
6. **Isolation:** a second session cannot see the first session's account; a second user in the same session gets `404` for the first user's project.
7. **Account:** patch name; delete account → subsequent `me` is `401`.

**Manual demo script (frontend + backend running).**

| Step | Action | Expected |
|---|---|---|
| 1 | Open `/register`, submit with a weak password | Field errors from the server appear |
| 2 | Register with valid details | Lands on `/home` with seeded content |
| 3 | **Create:** Quick add a task; create a project from a template | Both appear immediately and on their pages |
| 4 | **Read:** open the project page, Tasks, Library | Data comes from the server |
| 5 | **Update:** mark a task done, edit a project name, change account name | Changes persist while navigating |
| 6 | **Delete:** delete a task; delete a project | Gone from every view; project's tasks gone too |
| 7 | Log out, then log in with the same details | Works, and the changes are still there |
| 8 | Refresh the browser | Session is new: `/home` redirects to `/login`; registering again works from a clean slate |

**Existing checks must stay green:** `npm run lint` and `npm run build` in `client/` after any frontend phase; run the changed pages at phone and desktop widths.

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| The static fixtures and the server seed drift apart | `seed.js` imports no client code; it carries a copy and a comment naming `fixtures.js`. Drift is acceptable because the frontend renders whatever the snapshot returns |
| Rewriting `store.js` breaks Undo or the "Changes this visit" list | Keep its public function names and the history stack; only the source of base data and the write path change (F4, F5). Test Undo explicitly in the demo script |
| The UI claims things are unsaved when they now are saved | Dedicated labelling phase F7 and a grep for "Preview" and "Nothing is saved" before finishing |
| Express `5.3.0` differences (async handlers, path syntax) | Use Express 5's native async error propagation; no wildcard route syntax beyond what is needed; the smoke test covers every route |
| Memory growth from abandoned sessions | TTL sweep (`setInterval(...).unref()`), 500-session and per-user record caps |
| A long, unlimited-feeling scope | Required scope is projects and tasks CRUD plus auth and account. Everything else is read-only seed data (section 6) |

## 12. Open questions for the owner

Defaults are in bold; implementation can proceed on them unless the owner says otherwise.

| # | Question | Default |
|---|---|---|
| Q1 | Does "after refreshing it will reset all data" mean a **browser refresh** (new empty session), or only a **server restart**? | **Browser refresh and server restart both reset** (D1) |
| Q2 | Should a newly registered account start with **seeded sample content** or empty? | **Seeded** (D9) |
| Q3 | Keep the landing page's "Explore the demo" and the login page's "Continue as demo user" working? | **Yes, through `POST /api/auth/demo`** |
| Q4 | Remove the class-activity `/` and `/greetings` routes in `Server/server.js`? | **Keep both; remove only the hard-coded `/login`** |
| Q5 | Is it acceptable that milestones, requirements, files, and changes are read-only for now? | **Yes** (section 6) |
| Q6 | One server port (8000) and Vite proxy, or CORS with a separate origin? | **8000 with the Vite proxy** (D7) |

## 13. Documentation to update when implementation starts

Per [INSTRUCTIONS.md](../../../INSTRUCTIONS.md): record each change in `LOG.md`; update `CODEMAP.md` (new `Server/src/` tree, API routes, new client files); update `README.md` (how to run both apps, the demo script, the "session-only backend" limitation); update `CONTEXT.md` (the line saying the backend is only a placeholder, and the "Frontend only" rule, which no longer holds once F1 lands); add an implementation-status section to this plan as each phase completes.

## 14. Implementation status

**Revision 2 (2026-11-21):** the owner approved the defaults in section 12 and implementation started on branch `backend-dev`.

| Phase | Status |
|---|---|
| B1 Foundation | Done. `Server/src/app.js`, config, error handler, health route; hard-coded `/login` removed (`/` and `/greetings` kept, Q4) |
| B2 Sessions and auth | Done. Sandbox store with TTL sweep and caps, scrypt passwords, register, login, logout, me, demo |
| B3 Workspace read | Done. Seed copied from `fixtures.js` into `seed-data.json`; `GET /api/workspace` and list/get routes |
| B4 Projects and tasks CRUD | Done, including cascade delete, ownership checks, limits, and validation |
| B5 Account | Done. Read, update, delete (removes every owned record) |
| B6 Automated test | Done. `npm test` in `Server/` runs 9 tests, all passing |
| F1 API client and session | Done. `lib/api.js`, `lib/auth.js`, Vite `/api` proxy |
| F2 Register and login wiring | Done. Server errors mapped onto the existing banners and field errors; "Continue as demo user" uses `/api/auth/demo` |
| F3 Route guard and logout | Done. `WorkspaceGate`, `/demo` entry for "Explore the demo", Log out in the account menu |
| F4 Server-backed workspace data | Done. `data/store.js` loads the snapshot; selectors and components unchanged |
| F5 Writes through the API | Done. Task changes are optimistic with rollback on failure; Undo is saved too; Quick add and templates create on the server |
| F6 Update and Delete UI | Done. Edit and Delete for tasks (detail panel) and projects (project header), account Save and Delete account |
| F7 Honest labelling | Done for the actions that are now real; Preview wording stays on files, requirements, milestones, and recovery pages |

**Verification:** `npm test` (9 passing), `npm run lint` and `npm run build` in `client/` (clean), and a Playwright run against both servers covering the guard redirect, weak and valid registration, template project create, project edit and delete, Quick add, task edit, done, and delete, profile save, log out and log in, wrong-password banner, demo entry, account delete, and the reload reset.

**Known limitations:** the Home page title test and phone-width visual checks of the new dialogs were not run; milestones, requirements, files, and changes remain read-only (section 6); a server restart while a page is open makes requests answer `SESSION_EXPIRED` until the page is reloaded.
