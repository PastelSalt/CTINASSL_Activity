# AUDIT-B-01 — Server Backend Audit (`backend-dev`)

**Date:** 2026-12-03  
**Branch:** `backend-dev` (`884b030` — *Connect client to the demo API: auth, server-backed workspace, project and task CRUD*)  
**Target Scope:** `Server/` (plus direct integration points in `client/`)  
**Implemented Against:** [PLAN-B-00](./PLAN-B-00.md)

---

## 1. Executive Summary

`backend-dev` runs a **minimal, session-scoped, in-memory Express 5 REST backend** with zero runtime dependencies beyond `express@5.3.0`. There is no database driver, no `.env` loader, and no disk persistence: all sessions, accounts, and workspace records live inside a single module-level `Map` in `Server/src/store/sessions.js`.

**Overall verdict:** The codebase is clean, modular, strictly validated, and backed by 9 passing end-to-end tests (`node --test`). However, routes mutate synchronous in-memory arrays directly without a data-access/repository layer, and seeded records reuse fixed string IDs (`project-garden`, `m5`, etc.) per user. Migrating to local MongoDB is straightforward once storage access is moved behind async Mongoose models and compound `{ userId, id }` indexing.

---

## 2. File & Module Inventory (`Server/`)

| Path | Role & Key Exports | Observations |
|---|---|---|
| [Server/package.json](../../../Server/package.json) | Manifest (`type: commonjs`, scripts: `start`, `dev`, `test`) | Runtime dep: `express@5.3.0`; dev dep: `nodemon@3.0.1`. No `mongoose` or `dotenv`. |
| [Server/server.js](../../../Server/server.js) | Process entry point | Calls `createApp()` and `app.listen(PORT)`. No DB connect step or graceful `SIGINT`/`SIGTERM` shutdown. |
| [Server/src/app.js](../../../Server/src/app.js) | `createApp()` factory | Disables `x-powered-by`, configures `express.json`/`urlencoded` (`100kb`), mounts legacy `GET /` & `POST /greetings`, mounts `/api` router, JSON 404, `errorHandler`, and calls `startSweeper()`. |
| [Server/src/config.js](../../../Server/src/config.js) | Static runtime constants | `PORT` (`process.env.PORT \|\| 8000`), `BODY_LIMIT` (`100kb`), `SESSION_TTL_MS` (`2h`), `SWEEP_INTERVAL_MS` (`5m`), `MAX_SESSIONS` (`500`), `MAX_PROJECTS_PER_USER` (`100`), `MAX_TASKS_PER_USER` (`500`), `MAX_USERS_PER_SESSION` (`10`). |
| [Server/src/middleware/session.js](../../../Server/src/middleware/session.js) | `session`, `requireUser` | `session` reads `X-Session-Id` → attaches `req.sandbox` (`401 SESSION_REQUIRED` / `410 SESSION_EXPIRED`). `requireUser` finds `req.sandbox.userId` → attaches `req.user` (`401 AUTH_REQUIRED`). |
| [Server/src/store/sessions.js](../../../Server/src/store/sessions.js) | `createSession`, `getSession`, `deleteSession`, `sweep`, `startSweeper`, `sessionCount` | Holds `const sessions = new Map()`. Each sandbox embeds `users[]` and all 6 workspace arrays. TTL sweeper runs on `setInterval(...).unref()`. |
| [Server/src/store/seed.js](../../../Server/src/store/seed.js) | `seedWorkspace(sandbox, userId)` | Deep-clones `seed-data.json` via `JSON.parse(JSON.stringify(seed))` and appends `{ ...record, userId }` into each sandbox collection array. |
| [Server/src/store/seed-data.json](../../../Server/src/store/seed-data.json) | Static starter fixture JSON | 6 projects, 9 milestones, 15 tasks, 9 requirements, 18 files, 9 changes (66 records total per user). |
| [Server/src/lib/errors.js](../../../Server/src/lib/errors.js) | `ApiError`, `notFound`, `errorHandler` | Formats `{ error: { code, message, fields? } }`. Maps `ApiError`, `entity.parse.failed` (`400`), `entity.too.large` (`413`), and fallback `500` without leaking stack traces. |
| [Server/src/lib/ids.js](../../../Server/src/lib/ids.js) | `newSessionId`, `newRecordId` | `newSessionId()` generates 128-bit hex; `newRecordId(prefix)` generates `${prefix}-<10 hex chars>` (40 bits). |
| [Server/src/lib/password.js](../../../Server/src/lib/password.js) | `hashPassword`, `verifyPassword` | Uses `crypto.scryptSync(password, salt, 64)` with 16-byte random hex salt and `crypto.timingSafeEqual`. |
| [Server/src/lib/records.js](../../../Server/src/lib/records.js) | `COLLECTIONS`, `publicUser`, `publicRecord`, `mine`, `findMine`, `removeUserRecords` | Strips `userId` in `publicRecord`; filters in-memory arrays on `sandbox[collection]` by `userId`. |
| [Server/src/lib/validate.js](../../../Server/src/lib/validate.js) | Validators & sanitizers | Validates names, emails, password complexity (12+ chars, upper/lower, digit/symbol), `projectInput(raw, partial)`, and `taskInput(raw, partial)`. |
| [Server/src/routes/health.js](../../../Server/src/routes/health.js) | `GET /api/health` | Returns `{ ok: true }` unconditionally. |
| [Server/src/routes/sessions.js](../../../Server/src/routes/sessions.js) | `POST /api/sessions`, `DELETE /api/sessions/current` | Creates or deletes a sandbox in `sessions` Map. |
| [Server/src/routes/auth.js](../../../Server/src/routes/auth.js) | `/api/auth/*` | Register, login (with dummy scrypt timing mitigation), logout, `me`, and `demo` account creation/login. |
| [Server/src/routes/account.js](../../../Server/src/routes/account.js) | `/api/account` | Read, partial update (`name`, `email`), and hard delete (removes user + all owned records + clears `sandbox.userId`). |
| [Server/src/routes/workspace.js](../../../Server/src/routes/workspace.js) | `GET /api/workspace` | Returns snapshot `{ projects, milestones, tasks, requirements, files, changes }` filtered by `req.user.id`. |
| [Server/src/routes/projects.js](../../../Server/src/routes/projects.js) | `/api/projects`, `/api/projects/:id` | List, read, create (with optional starter `milestones[]` and `tasks[]`), patch, and cascade delete. |
| [Server/src/routes/tasks.js](../../../Server/src/routes/tasks.js) | `/api/tasks`, `/api/tasks/:id` | List (`?projectId=`, `?status=`), read, create, patch, and delete with `taskIds` link cleanup. |
| [Server/test/api.test.js](../../../Server/test/api.test.js) | Automated smoke suite | 9 `node:test` integration tests using global `fetch` against `createApp().listen(0)`. |

---

## 3. API Surface Matrix

### Core `/api` Endpoints

| Method | Path | Middleware | Success | Error Codes | Storage Operations |
|---|---|---|---|---|---|
| `GET` | `/api/health` | — | `200` | — | None |
| `POST` | `/api/sessions` | — | `201` | `503 SERVER_BUSY` | Inserts sandbox into `sessions` Map |
| `DELETE` | `/api/sessions/current` | `session` | `204` | `401`, `410` | Deletes sandbox from `sessions` Map |
| `POST` | `/api/auth/register` | `session` | `201` | `400`, `401`, `409 EMAIL_TAKEN` / `LIMIT_REACHED`, `410` | Pushes user, calls `seedWorkspace`, sets `sandbox.userId` |
| `POST` | `/api/auth/login` | `session` | `200` | `400`, `401 INVALID_CREDENTIALS`, `410` | Looks up user by normalized email in `sandbox.users`, sets `sandbox.userId` |
| `POST` | `/api/auth/logout` | `session` | `204` | `401`, `410` | Sets `sandbox.userId = null` |
| `GET` | `/api/auth/me` | `session`, `requireUser` | `200` | `401`, `410` | Reads `req.user` |
| `POST` | `/api/auth/demo` | `session` | `200` | `401`, `409 LIMIT_REACHED`, `410` | Finds or creates `demo@tsumugi.example` in sandbox, seeds workspace, sets `sandbox.userId` |
| `GET` | `/api/account` | `session`, `requireUser` | `200` | `401`, `410` | Reads `req.user` |
| `PATCH` | `/api/account` | `session`, `requireUser` | `200` | `400`, `401`, `409 EMAIL_TAKEN`, `410` | Checks email uniqueness within `sandbox.users`, mutates `req.user.name` / `email` |
| `DELETE` | `/api/account` | `session`, `requireUser` | `204` | `401`, `410` | Calls `removeUserRecords` across 6 collections, removes user, clears `sandbox.userId` |
| `GET` | `/api/workspace` | `session`, `requireUser` | `200` | `401`, `410` | Filters all 6 `COLLECTIONS` by `userId`, strips `userId` |
| `GET` | `/api/projects` | `session`, `requireUser` | `200` | `401`, `410` | Filters `projects` by `userId` |
| `GET` | `/api/projects/:id` | `session`, `requireUser` | `200` | `401`, `404`, `410` | Finds project by `id` + `userId` |
| `POST` | `/api/projects` | `session`, `requireUser` | `201` | `400`, `401`, `409 LIMIT_REACHED`, `410` | Inserts 1 project + optional starter milestones & tasks |
| `PATCH` | `/api/projects/:id` | `session`, `requireUser` | `200` | `400`, `401`, `404`, `410` | Mutates project + sets `updatedAt: DEMO_DAY` |
| `DELETE` | `/api/projects/:id` | `session`, `requireUser` | `204` | `401`, `404`, `410` | Deletes project + owned records matching `projectId` across 5 collections; pulls removed task IDs from `files[].taskIds` and `changes[].taskIds` |
| `GET` | `/api/tasks` | `session`, `requireUser` | `200` | `401`, `410` | Filters `tasks` by `userId` + optional `projectId` & `status` |
| `GET` | `/api/tasks/:id` | `session`, `requireUser` | `200` | `401`, `404`, `410` | Finds task by `id` + `userId` |
| `POST` | `/api/tasks` | `session`, `requireUser` | `201` | `400`, `401`, `404`, `409 LIMIT_REACHED`, `410` | Verifies project & optional milestone ownership, inserts task |
| `PATCH` | `/api/tasks/:id` | `session`, `requireUser` | `200` | `400`, `401`, `404`, `410` | Verifies task, target `projectId`, and target `milestoneId` ownership, mutates task |
| `DELETE` | `/api/tasks/:id` | `session`, `requireUser` | `204` | `401`, `404`, `410` | Removes task + filters `task.id` out of `files[].taskIds` and `changes[].taskIds` |

### Legacy Root Routes (`Server/src/app.js`)

- `GET /` → returns `'Hello!'`
- `POST /greetings` → echoes `{ name, course, section, messages }`

---

## 4. Data Model & Seed Audit

### Current In-Memory Entities

1. **Sandbox / Session:** `{ id, createdAt, lastSeenAt, userId, users[], projects[], milestones[], tasks[], requirements[], files[], changes[] }`
2. **User:** `{ id, name, email, createdAt, salt, passwordHash }`
3. **Project (6 seeded):** `{ id, userId, name, category, kind, status, tone, tags[], description, objective, start, end, updatedAt, lastOpenedAt, phases[], phaseIndex }`
4. **Milestone (9 seeded, read-only except template create & project cascade):** `{ id, userId, projectId, title, description, start, due, phase, afterId, order? }`
5. **Task (15 seeded):** `{ id, userId, projectId, milestoneId, title, notes, status, priority, due, blocked, subtasks[{ text, done }], requirementIds[], fileIds[], changeIds[] }`
6. **Requirement (9 seeded, read-only except cascades):** `{ id, userId, projectId, title, type, status, verified, milestoneId, description, acceptance }`
7. **File (18 seeded, read-only except cascades & `taskIds` cleanup):** `{ id, userId, projectId, name, kind, ext, bytes, tags[], updatedAt, description, requirementIds[], taskIds[], milestoneId }`
8. **Change (9 seeded, read-only except cascades & `taskIds` cleanup):** `{ id, userId, projectId, at, summary, recordType, recordId, reviewed, requirementIds[], taskIds[], fromVersion, toVersion, diff }`

### Critical Seed ID Finding

`Server/src/store/seed-data.json` uses fixed, human-readable IDs (`project-garden`, `m5`, etc.) so client routes like `/projects/project-garden` work out of the box. In memory, each user copy is isolated by `userId` inside an array. **In MongoDB**, if multiple users share a single `projects` (or `tasks`, `milestones`, etc.) collection, `id` **cannot** serve as the global primary `_id`; doing so would immediately trigger duplicate-key errors (`E11000`) on the second registered user.

---

## 5. Client Coupling Audit

Checked [client/vite.config.js](../../../client/vite.config.js), [client/src/lib/api.js](../../../client/src/lib/api.js), and [client/src/lib/auth.js](../../../client/src/lib/auth.js):

- **Dev proxy:** Vite proxies `/api` to `http://localhost:8000`, avoiding CORS configuration during local development.
- **Session transport:** `client/src/lib/api.js` stores `sessionId` in a module variable only (never `localStorage` or cookies), calls `POST /api/sessions` lazily via `ensureSession()`, sends `X-Session-Id`, and clears `sessionId` on HTTP `410`.
- **Auth expectations:** `auth.js` assumes `/auth/register`, `/auth/login`, `/auth/demo`, `/auth/logout`, `/account` (`PATCH`, `DELETE`), and `/sessions/current` (`DELETE`) preserve the exact JSON shapes (`{ user }`, `{ sessionId }`, `{ error: { code, message, fields? } }`).
- **Refresh behavior:** Because `client/src/lib/api.js` intentionally drops `sessionId` on browser refresh, persisting users in MongoDB will still require the client either to log back in after a refresh OR to opt in to storing `sessionId` in `sessionStorage`/`localStorage` (plus hydrating `GET /api/auth/me` on load).

---

## 6. Detailed Audit Findings

### High Priority (Must Address for MongoDB Integration)

- **F-01 — No Repository / Storage Abstraction:**  
  Routes (`auth.js`, `account.js`, `workspace.js`, `projects.js`, `tasks.js`) directly read and mutate `req.sandbox[collection]` arrays synchronously using `mine`, `findMine`, and `Array.prototype.filter`. Replacing the in-memory store requires refactoring all route handlers and `session`/`requireUser` middleware to `async` database queries.
- **F-02 — Non-Unique Seeded `id` Values Across Users:**  
  Every seeded user receives `project-garden`, `m5`, etc. MongoDB collections must keep MongoDB's generated `ObjectId` as `_id` (stripped before returning JSON) and index `{ userId: 1, id: 1 }` as unique instead of `{ id: 1 }`.
- **F-03 — Session-Scoped User & Data Lifetime:**  
  In `sessions.js`, users and their projects/tasks are trapped inside an ephemeral `Sandbox` object. Once moved to MongoDB, **users and workspace records must live in top-level collections (`users`, `projects`, etc.) independent of session documents**, while `sessions` becomes a lightweight session pointer (`{ id, userId, createdAt, lastSeenAt }`) backed by a MongoDB TTL index.
- **F-04 — Lifecycle, Health Check, and DB Error Mapping Missing:**  
  - `server.js` listens immediately without awaiting a database connection.  
  - `app.js` calls `startSweeper()` unconditionally (`setInterval`), which is unnecessary once MongoDB TTL indexes handle session expiry.  
  - `GET /api/health` always returns `{ ok: true }` without checking `mongoose.connection.readyState`.  
  - `errorHandler` in `lib/errors.js` does not handle MongoDB/Mongoose errors (`11000` duplicate key → `409`, `ValidationError` / `CastError` → `400`, topology/connection errors → `503`).

### Medium Priority (Integrity, Validation & Testing)

- **F-05 — Multi-Collection Cascade Deletes Without Transactions:**  
  `DELETE /api/projects/:id` deletes across 5 collections (`milestones`, `tasks`, `requirements`, `files`, `changes`) plus `projects`, and removes deleted task IDs from `files[].taskIds` and `changes[].taskIds`. `DELETE /api/tasks/:id` also cleans `taskIds`. `DELETE /api/account` deletes across all 6 collections plus `users`. Standalone local MongoDB installations do **not** run as a replica set, so multi-document ACID transactions are unavailable by default; deletes must be ordered child-first with `$pull` array updates.
- **F-06 — Validation & Date Edge Cases:**  
  - `PATCH /api/projects/:id` (`validate.js` line 82) only enforces `end >= start` if **both** `start` and `end` appear in the same PATCH payload; updating only `end` to precede an existing `start` currently passes.  
  - `phaseIndex` is validated as a non-negative integer (`>= 0`) without checking `phaseIndex < phases.length`.  
  - `projects.js` stamps `updatedAt` and `lastOpenedAt` with the hard-coded constant `DEMO_DAY = '2026-11-12'`.
- **F-08 — Test Suite Assumes Ephemeral Isolated Sandboxes:**  
  `Server/test/api.test.js` runs directly against `createApp()`. With MongoDB, tests must target a separate database (`tsumugi_test`) and clear collections before/after runs so test execution never pollutes the development database inspected in MongoDB Compass. Note also: `test('accounts are isolated between sessions...')` expects an account registered in session A not to be visible in session B — once accounts persist globally in `users`, cross-session login *will* succeed (that test assertion will need updating to reflect persistent accounts, while cross-user record isolation remains enforced).

### Low Priority (Security, Config & Hygiene)

- **F-07 — Operational & Security Hardening Notes:**  
  - **Environment configuration:** No `dotenv` loading exists yet; `.gitignore` already ignores `.env` and `.env.*` while whitelisting `!.env.example`.  
  - **Sensitive fields:** `User` documents store `salt` and `passwordHash`. Mongoose schemas should mark these `select: false` (or explicitly exclude them) in addition to `publicUser()` filtering.  
  - **Password hashing:** `scryptSync` blocks the Node event loop during registration/login; async `crypto.scrypt` can be adopted without changing stored hash formats.  
  - **Legacy routes:** `GET /` and `POST /greetings` remain in `src/app.js` from class activities.

---

## 7. Readiness Scorecard (Keep vs. Refactor)

| Component | Disposition | Reason |
|---|---|---|
| `lib/validate.js` | **Keep & enhance** | Validation rules and error field keys match client UI (`forms.jsx`); only add merged date-range and `phaseIndex` bounds checks. |
| `lib/errors.js` | **Keep & extend** | Clean error contract; add Mongoose/MongoDB error translation. |
| `lib/password.js`, `lib/ids.js` | **Keep** | `scrypt` + `timingSafeEqual` and hex IDs work identically with MongoDB. |
| `src/config.js` | **Extend** | Load `.env` via `dotenv`, add `MONGODB_URI` and `MONGODB_TEST_URI`. |
| `src/store/sessions.js` | **Replace** | Replace `Map` + `setInterval` sweeper with Mongoose `Session` model + TTL index. |
| `src/store/seed.js` | **Refactor to async** | Convert array pushes to `insertMany` calls per collection using `seed-data.json`. |
| `src/middleware/session.js` | **Refactor to async** | Query `Session` and `User` collections in MongoDB. |
| `src/routes/*.js` | **Refactor to async** | Express 5 natively forwards async errors to `errorHandler`; replace `mine`/`findMine` with Mongoose queries. |
| `test/api.test.js` | **Update & expand** | Connect to `tsumugi_test`, reset DB in `before`/`after`, update cross-session user expectations, add restart persistence test. |
