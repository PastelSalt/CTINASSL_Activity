# PLAN-B-01 — Local MongoDB & MongoDB Compass Integration Plan (Deployment-Ready Foundation)

## Plan status

**Status:** Implemented and verified on `backend-dev` (`db:indexes` synced all 8 collections in `tsumugi`; all 8 `Server/test/api.test.js` tests passed against `tsumugi_test`)  
**Branch:** `backend-dev` (`main` remains untouched until local testing is verified and ready to merge & deploy)  
**Audit baseline:** [AUDIT-B-01](./AUDIT-B-01.md)  
**Supersedes storage model from:** [PLAN-B-00](./PLAN-B-00.md) (separates persistent MongoDB accounts from the pure in-memory public demo playground)

---

## 1. Goal and non-goals

### Goal

Replace the ephemeral in-memory `Map` store for real accounts in `Server/` with a **local MongoDB** database via **Mongoose**, designed explicitly as **pre-preparation for real production deployment**, so that:

1. **Real accounts start clean and persist:** Registering a new account creates a clean, empty workspace in MongoDB (no seeded accounts, no seeded sample projects) that persists across browser refreshes and server restarts.
2. **Public demo stays a zero-DB playground:** `POST /api/auth/demo` ("Explore the demo" / "Continue as demo user") remains publicly accessible both locally and in production, running strictly in an **isolated in-memory sandbox** that never reads from or writes to MongoDB.
3. **Fail-fast local DB requirement:** Running the backend locally **requires** a live connection to the local MongoDB engine (default no-auth `mongodb://127.0.0.1:27017/tsumugi`). If MongoDB is unreachable, startup fails immediately with a clear error rather than silently falling back.
4. **MongoDB Compass visibility:** Every real user, session, project, and task is cleanly stored in top-level collections and directly inspectable in **MongoDB Compass**, free of demo clutter.
5. **Stay logged in across refresh:** Real sessions use an `HttpOnly` session cookie + `GET /api/auth/me` hydration so refreshing the page keeps the user signed in like a real deployed app.
6. **Ready for `main` and live deployment:** Moving later from `backend-dev` (local MongoDB) to `main` (hosted Node + MongoDB Atlas) requires environment variables rather than rewriting backend routes.

### Non-goals (deferred to the live deployment phase)

- Provisioning cloud infrastructure (MongoDB Atlas cluster, hosting provider, DNS, TLS termination).
- CI/CD pipelines, Dockerfiles/Compose, or centralized log aggregation services.
- Email verification, forgot/reset password mailers, or OAuth/SSO providers.
- GridFS / object-storage (S3/R2) binary file uploads.
- Adding full write endpoints for read-only workspace entities (`milestones`, `requirements`, `files`, `changes`).

---

## 2. Key Architectural Decisions (D1–D10)

| # | Decision | Rationale |
|---|---|---|
| **D1** | **ODM & production essentials:** Add `mongoose`, `dotenv`, `cookie-parser` for MongoDB + session cookies, plus `helmet`, `cors`, and `express-rate-limit` for deployment hardening. | Minimal, standard Express ecosystem dependencies for persistence, cookie auth, and production security headers/rate limiting. |
| **D2** | **Fail-fast local & production DB config:** Use default local no-auth URI `MONGODB_URI=mongodb://127.0.0.1:27017/tsumugi` (and `MONGODB_TEST_URI=mongodb://127.0.0.1:27017/tsumugi_test`) in `Server/.env`. Startup **always requires** `connectDb()` to succeed (exits non-zero with a clear error if MongoDB is down, both locally and in production) and fails fast if `MONGODB_URI` is missing in `NODE_ENV=production`. | Matches the default local MongoDB installation (`127.0.0.1` avoids Windows IPv6 `::1` issues), guarantees you never mistake an unpersisted fallback for a working database, and switches cleanly to `mongodb+srv://...` for Atlas. |
| **D3** | **Compass-friendly 8-collection design:** Store 8 flat top-level collections (`users`, `sessions`, `projects`, `milestones`, `tasks`, `requirements`, `files`, `changes`) in database `tsumugi`. | Every real user, session, project, and task is directly viewable and queryable in MongoDB Compass. |
| **D4** | **ID strategy (`_id` vs `id`):** Keep MongoDB's generated `ObjectId` as `_id` internally, store application string `id` (`u-...`, `p-...`, `t-...`) alongside `userId`, enforce `{ userId: 1, id: 1 }` unique indexes, and strip `_id`, `__v`, and `userId` in `publicRecord()`. | Keeps the existing JSON API contract intact (`AUDIT-B-01` F-02) and safely scopes record IDs per user. |
| **D5** | **Persistent `HttpOnly` cookie sessions for real accounts:** Store real sessions in MongoDB `sessions` (`{ id, userId, createdAt, lastSeenAt }`) with a TTL index (`expireAfterSeconds: 7200` on `lastSeenAt`), delivered via an **`HttpOnly`, `SameSite=Lax` (configurable `COOKIE_SAME_SITE`), `Secure` (in production)** cookie (`tsumugi_sid`). On page load, `client/` calls `GET /api/auth/me` so users stay logged in across refresh. | Real accounts behave like a production web app across F5 refreshes, resist XSS token theft, and support both same-origin proxies and cross-origin deployments via env config. |
| **D6** | **Public demo = pure in-memory playground (zero DB contact):** `POST /api/auth/demo` stays publicly available in all environments, creating an ephemeral in-memory sandbox seeded from `seed-data.json` (identified via `X-Session-Id` header in memory only). Demo requests **never read from or write to MongoDB**; refreshing the browser or clicking "Reset demo" resets only the memory playground. | Lets anyone explore a pre-populated workspace without creating fake users in MongoDB or cluttering Compass. |
| **D7** | **Clean empty workspace for registered users:** `POST /api/auth/register` creates the user in MongoDB with **no seeded records** and **no seeded/default accounts** in the database. | Real users start with a clean slate; `seed-data.json` is used exclusively by the in-memory demo playground. |
| **D8** | **Express 5 async routes & DB error mapping:** Route handlers dispatch cleanly to either the MongoDB store (cookie session) or the in-memory playground (`X-Session-Id` demo session). Mongoose/MongoDB errors translate in `errorHandler` (`11000` → `409`, `ValidationError`/`CastError` → `400`, DB unavailable → `503`). | Preserves one unified `/api/*` contract for the frontend while keeping real DB persistence completely isolated from demo mode. |
| **D9** | **Non-transactional cascade deletes:** Encapsulate child-first deletes (`milestones`, `tasks`, `requirements`, `files`, `changes`, then `projects`) plus `$pull` on `files.taskIds` / `changes.taskIds` in one module. | Works on standalone local MongoDB without replica sets and can be wrapped in an Atlas transaction later without touching routes. |
| **D10** | **Production hygiene & audit fixes:** Upgrade `scryptSync` to async `crypto.scrypt`, validate `end >= start` and `phaseIndex < phases.length` on `PATCH /projects/:id`, replace `DEMO_DAY` with real ISO dates, set `autoIndex: NODE_ENV !== 'production'` with `npm run db:indexes`, and report DB connectivity on `GET /api/health`. | Closes `AUDIT-B-01` F-04, F-06, and F-07 before merging to `main`. |

---

## 3. MongoDB Schema & Index Specification (Database: `tsumugi`)

*Note: Demo playground users and records never enter MongoDB; only real registered accounts and their records exist in these collections.*

All Mongoose schemas use `{ versionKey: false }` and `autoIndex: config.NODE_ENV !== 'production'`.

| Collection | Core Fields | Indexes | Compass & Deployment Notes |
|---|---|---|---|
| `users` | `id` (String, req, `u-...`), `name` (String, req), `email` (String, req, lowercase/trim), `createdAt` (String, req), `salt` (String, `select: false`), `passwordHash` (String, `select: false`) | `{ id: 1 }` unique; `{ email: 1 }` unique | `salt` and `passwordHash` stay visible in Compass for debugging, never returned by API. |
| `sessions` | `id` (String, req, 128-bit hex), `userId` (String, nullable, default `null`), `createdAt` (Date, default `Date.now`), `lastSeenAt` (Date, default `Date.now`) | `{ id: 1 }` unique; `{ lastSeenAt: 1 }` TTL (`expireAfterSeconds: 7200`) | MongoDB automatically expires idle real sessions after 2 hours. |
| `projects` | `id`, `userId`, `name`, `category`, `kind`, `status`, `tone`, `tags[]`, `description`, `objective`, `start`, `end`, `phases[]`, `phaseIndex`, `updatedAt`, `lastOpenedAt` | `{ userId: 1, id: 1 }` unique; `{ userId: 1 }` | Filter in Compass with `{ userId: "<userId>" }`. |
| `milestones` | `id`, `userId`, `projectId`, `title`, `description`, `start`, `due`, `phase`, `afterId`, `order` | `{ userId: 1, id: 1 }` unique; `{ userId: 1, projectId: 1 }` | Created via project templates; cascaded on project/account delete. |
| `tasks` | `id`, `userId`, `projectId`, `milestoneId`, `title`, `notes`, `status`, `priority`, `due`, `blocked`, `subtasks[{ text, done }]`, `requirementIds[]`, `fileIds[]`, `changeIds[]` | `{ userId: 1, id: 1 }` unique; `{ userId: 1, projectId: 1, status: 1 }` | Compound index supports fast `GET /api/tasks?projectId=...&status=...`. |
| `requirements` | `id`, `userId`, `projectId`, `title`, `type`, `status`, `verified`, `milestoneId`, `description`, `acceptance` | `{ userId: 1, id: 1 }` unique; `{ userId: 1, projectId: 1 }` | Ready for future CRUD; cascaded on project/account delete. |
| `files` | `id`, `userId`, `projectId`, `name`, `kind`, `ext`, `bytes`, `tags[]`, `updatedAt`, `description`, `requirementIds[]`, `taskIds[]`, `milestoneId` | `{ userId: 1, id: 1 }` unique; `{ userId: 1, projectId: 1 }` | `taskIds` cleaned via `$pull` on task/project delete. |
| `changes` | `id`, `userId`, `projectId`, `at`, `summary`, `recordType`, `recordId`, `reviewed`, `requirementIds[]`, `taskIds[]`, `fromVersion`, `toVersion`, `diff` | `{ userId: 1, id: 1 }` unique; `{ userId: 1, projectId: 1 }` | `taskIds` cleaned via `$pull` on task/project delete. |

---

## 4. Target File Layout

### Backend (`Server/`)

| Path | Status | Responsibility |
|---|---|---|
| `Server/.env.example` | **New** | Documents `NODE_ENV`, `PORT`, `MONGODB_URI`, `MONGODB_TEST_URI`, `CORS_ORIGIN`, `COOKIE_SAME_SITE`, `TRUST_PROXY`, `SESSION_TTL_SECONDS` |
| `Server/.env` | **New (gitignored)** | Local developer default MongoDB URI (`mongodb://127.0.0.1:27017/tsumugi`) |
| `Server/package.json` | **Modified** | Add `mongoose`, `dotenv`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit`; add `"db:indexes": "node scripts/sync-indexes.js"` |
| `Server/scripts/sync-indexes.js` | **New** | Connects to `MONGODB_URI`, runs `Model.syncIndexes()` for all 8 models, and exits |
| `Server/server.js` | **Modified** | Validate config, `await connectDb()` (exit `1` on failure), start `app.listen(PORT)`, handle `SIGINT`/`SIGTERM` graceful close |
| `Server/src/config.js` | **Modified** | Load `.env` via `dotenv`, export validated config |
| `Server/src/db/connect.js` | **New** | `connectDb(uri)`, `disconnectDb()`, `isDbReady()`, connection status logging |
| `Server/src/models/*.js` | **New** | 8 Mongoose models (`User`, `Session`, `Project`, `Milestone`, `Task`, `Requirement`, `File`, `Change`) + `index.js` |
| `Server/src/store/demoSandbox.js` | **Refactored from `sessions.js`** | In-memory playground store used **only** for `POST /api/auth/demo` sessions (TTL sweep + caps, zero DB calls) |
| `Server/src/store/seed.js` | **Modified** | Seeds **only** in-memory `demoSandbox` from `seed-data.json` (never writes to MongoDB) |
| `Server/src/lib/password.js` | **Modified** | Async `crypto.scrypt` + `timingSafeEqual` |
| `Server/src/lib/errors.js` | **Modified** | Map Mongoose `11000`, `ValidationError`, `CastError`, and DB connection errors |
| `Server/src/lib/records.js` | **Modified** | Strip `_id`, `__v`, `userId` in `publicRecord()`; shared workspace CRUD/cascade helpers for MongoDB vs demo sandbox |
| `Server/src/lib/validate.js` | **Modified** | Add `phaseIndex < phases.length` check and merged `start`/`end` validation helper |
| `Server/src/middleware/session.js` | **Modified** | Resolve `tsumugi_sid` `HttpOnly` cookie (MongoDB `Session` + `User`) or `X-Session-Id` demo sandbox (`req.isDemo`) |
| `Server/src/routes/*.js` | **Modified** | Async MongoDB operations for real users; sandbox operations when `req.isDemo` is true |
| `Server/test/api.test.js` | **Modified** | Connect to `MONGODB_TEST_URI`, wipe test collections between tests, verify persistence, clean registration, and demo isolation |

### Frontend (`client/`)

| Path | Status | Responsibility |
|---|---|---|
| `client/src/lib/api.js` | **Modified** | Send `credentials: 'include'` on `fetch('/api/...')` so `HttpOnly` cookies persist across F5 refresh; keep in-memory `X-Session-Id` strictly for demo playground mode |
| `client/src/lib/auth.js` | **Modified** | Call `GET /api/auth/me` during `bootstrapSession()` so logged-in real users stay authenticated after browser reload; keep demo mode ephemeral |

---

## 5. Phased Implementation Roadmap (M0–M7)

### Phase M0 — Local MongoDB, Compass & Env Readiness
- **Work:**
  - Verify the local MongoDB Windows service is running (`Get-Service MongoDB*` / `mongosh --eval "db.runCommand({ ping: 1 })"`).
  - Open **MongoDB Compass** and connect to `mongodb://127.0.0.1:27017` to confirm default local access works.
  - Install `mongoose`, `dotenv`, and `cookie-parser` in `Server/`.
  - Create `Server/.env.example` and `Server/.env` with `NODE_ENV=development`, `MONGODB_URI=mongodb://127.0.0.1:27017/tsumugi`, and `MONGODB_TEST_URI=mongodb://127.0.0.1:27017/tsumugi_test`.
- **Done when:** Compass connects locally, `.env` is ignored by git, and packages are listed in `Server/package.json`.

### Phase M1 — Mandatory DB Connection, Graceful Shutdown & Health Probe
- **Work:**
  - Create `Server/src/db/connect.js` with `connectDb(uri)` (`serverSelectionTimeoutMS: 5000`, `autoIndex: config.NODE_ENV !== 'production'`), `disconnectDb()`, and `isDbReady()`.
  - Update `Server/src/config.js` to load `.env` and require `MONGODB_URI` in production (defaulting to `mongodb://127.0.0.1:27017/tsumugi` locally).
  - Update `Server/server.js` to `await connectDb(config.MONGODB_URI)` before `app.listen()`. **If local MongoDB is stopped/unreachable, print a clear startup error and exit with code `1`.** Add `SIGINT`/`SIGTERM` graceful shutdown.
  - Update `Server/src/lib/errors.js` to map MongoDB `11000` (`409`), `ValidationError`/`CastError` (`400`), and disconnected DB errors (`503 DB_UNAVAILABLE`).
  - Update `Server/src/routes/health.js` so `GET /api/health` checks `isDbReady()` and returns `200 { ok: true, db: 'connected' }` or `503 { ok: false, db: 'disconnected' }`.
- **Done when:** Server refuses to start with a clear error when MongoDB is stopped, starts cleanly when MongoDB is running, and `/api/health` reports DB readiness.

### Phase M2 — Mongoose Models, Indexes & Demo Playground Isolation
- **Work:**
  - Create all 8 models under `Server/src/models/` with `{ userId: 1, id: 1 }` compound unique indexes on workspace collections, unique `{ email: 1 }` on `users`, and TTL index on `sessions.lastSeenAt`.
  - Create `Server/scripts/sync-indexes.js` and `"db:indexes"` script in `Server/package.json`.
  - Update `Server/src/lib/records.js` (`publicRecord` strips `_id`, `__v`, `userId`).
  - Refactor `Server/src/store/sessions.js` → `Server/src/store/demoSandbox.js` exclusively for the in-memory demo playground (`seed.js` only populates `demoSandbox`).
- **Done when:** `npm.cmd --prefix Server run db:indexes` builds all indexes cleanly in `tsumugi` and no seeded data is inserted into MongoDB.

### Phase M3 — Auth (`HttpOnly` Cookie + Refresh Persistence) & Account Routes
- **Work:**
  - Upgrade `Server/src/lib/password.js` to async `crypto.scrypt`.
  - Refactor `Server/src/middleware/session.js` + `cookie-parser`:
    - Real users carry an `HttpOnly`, `SameSite=Lax`, `Secure` (prod) `tsumugi_sid` cookie resolved against MongoDB `sessions` (refreshing `lastSeenAt`) and `users`.
    - Demo playground sessions carry `X-Session-Id` resolved against `demoSandbox` (`req.isDemo = true`).
  - Refactor `Server/src/routes/auth.js`:
    - `POST /api/auth/register`: saves user to MongoDB with **empty workspace** (no seeding), creates a MongoDB `Session`, sets `tsumugi_sid` cookie.
    - `POST /api/auth/login`: verifies password (`select('+salt +passwordHash')`), creates/updates MongoDB `Session`, sets `tsumugi_sid` cookie.
    - `POST /api/auth/logout`: clears `userId` on DB session (or demo sandbox) and clears cookie if appropriate.
    - `GET /api/auth/me`: returns logged-in user (restoring session across page refresh).
    - `POST /api/auth/demo`: creates an in-memory `demoSandbox` seeded with `seed-data.json` and returns `{ sessionId, user }` without touching MongoDB.
  - Refactor `Server/src/routes/account.js` (`GET`, `PATCH`, `DELETE /api/account`) against MongoDB for real users (or `demoSandbox` if in demo mode).
- **Done when:** Registering creates a clean user with 0 projects/tasks in Compass, while demo login works publicly with 0 documents added to MongoDB.

### Phase M4 — Workspace, Projects & Tasks CRUD
- **Work:**
  - Refactor `workspace.js`, `projects.js`, and `tasks.js` to run async Mongoose queries for real users (and `demoSandbox` when `req.isDemo` is true):
    - `GET /api/workspace`: returns `{ projects: [], milestones: [], tasks: [], requirements: [], files: [], changes: [] }` for a fresh real account (and populates as projects/tasks are created).
    - Fix `PATCH /projects/:id` merged `start`/`end` date-range check and `phaseIndex < phases.length` bounds check (`AUDIT-B-01` F-06); use real ISO dates for `updatedAt` / `lastOpenedAt`.
    - Child-first cascade delete on `DELETE /projects/:id` + `$pull` cleanup on `files.taskIds` and `changes.taskIds`.
    - Validate `projectId` and `milestoneId` ownership in MongoDB on task create/update.
- **Done when:** Projects and tasks created by a real user appear immediately in MongoDB Compass and survive server restarts.

### Phase M5 — Client Persistence Across Refresh & Demo Isolation
- **Work:**
  - Update `client/src/lib/api.js` to send `credentials: 'include'` on all `/api` requests and attach `X-Session-Id` only when in an active in-memory demo session.
  - Update `client/src/lib/auth.js` so `bootstrapSession()` calls `GET /api/auth/me` on load: if a valid `HttpOnly` cookie session exists, the user stays logged in after F5 refresh; if not, `user` is `null` and workspace routes redirect to `/login`.
  - Ensure "Explore the demo" / "Continue as demo user" enters the ephemeral in-memory playground (`demoSandbox`) and "Reset demo" resets only the memory playground.
- **Done when:** Refreshing the browser keeps a registered user logged in with all MongoDB data intact, while refreshing in Demo mode resets the demo playground without touching MongoDB.

### Phase M6 — Automated Tests on Isolated `tsumugi_test` DB
- **Work:**
  - Update `Server/test/api.test.js` to connect to `MONGODB_TEST_URI`, reset collections cleanly between tests, and verify:
    - Real registration starts with **0 seeded projects/tasks** in MongoDB.
    - Real user + projects + tasks persist across simulated restarts and `GET /api/auth/me` restores the session via cookie.
    - `POST /api/auth/demo` works publicly and leaves **0 records** in MongoDB `users`/`projects`/`tasks`.
    - Account delete removes the user and all owned records; project delete cascades cleanly.
- **Done when:** `npm.cmd --prefix Server test` passes 100% cleanly and leaves `tsumugi` (dev DB) untouched.

### Phase M7 — Pre-Deployment Security & Production Dry-Run
- **Work:**
  - Install `helmet`, `cors`, and `express-rate-limit` in `Server/`.
  - Configure `app.set('trust proxy', config.TRUST_PROXY)`, `helmet()`, env-driven `cors({ origin: config.CORS_ORIGIN, credentials: true })`, and rate limiting on `/api/auth/*`.
  - Remove or `NODE_ENV !== 'production'`-gate legacy `GET /` and `POST /greetings`.
  - Run a local production dry run (`NODE_ENV=production`, `npm.cmd --prefix client run build`, `npm.cmd --prefix Server run db:indexes`, `npm.cmd --prefix Server start`) against local MongoDB.
- **Done when:** Production dry run boots cleanly, passes `/api/health`, fails fast when MongoDB is stopped, and is ready to merge from `backend-dev` to `main` when you are confident.

---

## 6. MongoDB Compass Verification Guide

1. **Connect in Compass:** `mongodb://127.0.0.1:27017` → database **`tsumugi`**.

| Action in Browser (`http://localhost:5173`) | Collection(s) to Check in Compass | Expected Result (Click **Refresh** in Compass) |
|---|---|---|
| Click **"Explore the demo"** / **"Continue as demo user"** | `users`, `sessions`, `projects`, `tasks` | **0 new documents** in MongoDB (demo runs strictly in memory) |
| Register a new real account | `users`, `sessions` | 1 user doc (`salt` + `passwordHash`, no plain password); 1 session doc; **0** seeded projects/tasks |
| Create a project and tasks | `projects`, `milestones`, `tasks` | New docs appear immediately with `userId` matching your registered user |
| Press **F5** (refresh browser) | `sessions`, `projects`, `tasks` | User remains logged in; projects/tasks load straight from MongoDB |
| Restart backend (`rs` in `nodemon`) and refresh browser | `users`, `sessions`, `projects`, `tasks` | User remains logged in and all saved projects/tasks are still there |
| Delete a project | `projects`, `milestones`, `tasks` | Project and all child docs with that `projectId` are removed |
| Delete account | All 8 collections | User doc, session, and every record with that `userId` are deleted |

---

## 7. Audit-to-Plan Traceability Matrix

| Audit Finding ([AUDIT-B-01](./AUDIT-B-01.md)) | Addressed In | How It Is Resolved |
|---|---|---|
| **F-01** No storage/repository abstraction | M2, M3, M4 | Async Mongoose models + unified store dispatch (`MongoDB` vs `demoSandbox`) |
| **F-02** Seeded `id` collisions across users | M2 (D4) | Internal `ObjectId` `_id` + `{ userId: 1, id: 1 }` compound unique index; real users start empty |
| **F-03** Session sandbox traps user & data lifetime | M2, M3, M5 (D5, D6) | Real users/records live in MongoDB with `HttpOnly` cookie + TTL `sessions`; demo stays in `demoSandbox` |
| **F-04** Missing DB connect, graceful shutdown, health check & error map | M1 (D2, D8, D10) | Mandatory `connectDb()` (fail fast if down), `SIGINT`/`SIGTERM` close, `/api/health`, error translation |
| **F-05** Multi-collection cascade deletes without transactions | M4 (D9) | Encapsulated child-first `deleteMany` + `$pull` cleanup on `files.taskIds` / `changes.taskIds` |
| **F-06** Partial `PATCH` date/phase validation & fixed `DEMO_DAY` | M4 (D10) | Validate merged `{ start, end }` and `phaseIndex < phases.length`; real ISO date stamps |
| **F-07** Env config, `scryptSync`, `select: false`, legacy routes & prod hardening | M0, M2, M3, M7 | `dotenv`, async `scrypt`, `select: false` credentials, `helmet`/`cors`/rate-limit, `db:indexes` |
| **F-08** Tests tied to ephemeral sandboxes | M6 (D2) | Isolated `tsumugi_test` DB + clean registration, refresh persistence, and demo isolation tests |

---

## 8. Windows Pitfalls & Cutover Checklist

### Windows & Local MongoDB Pitfalls
- **`localhost` vs `127.0.0.1`:** Always use `127.0.0.1` in `MONGODB_URI` so Node does not attempt IPv6 `::1`.
- **PowerShell script policy:** Run `npm.cmd` in PowerShell (or use Command Prompt / Git Bash) since `npm.ps1` is blocked.
- **MongoDB service stopped:** Because local startup requires MongoDB, verify `Get-Service MongoDB*` is running before `npm.cmd --prefix Server run dev`.
- **Compass refresh:** Click **Refresh** in Compass after UI mutations to view the latest documents.

### Pre-Deployment Cutover Checklist (`backend-dev` → `main` → Live Host)
1. Merge `backend-dev` into `main` once local testing and Compass verification pass.
2. Create a MongoDB Atlas cluster and database user; set `MONGODB_URI="mongodb+srv://..."` on the hosting service (and paste into Compass to inspect live data).
3. Run `npm run db:indexes` once against the live DB (`autoIndex` is off when `NODE_ENV=production`).
4. Set `NODE_ENV=production`, `TRUST_PROXY=1`, and (if frontend and backend are on separate domains) `CORS_ORIGIN=https://<frontend-domain>` + `COOKIE_SAME_SITE=none`.
5. Build `client/` (`npm run build`) and serve over HTTPS (`Secure` cookies require HTTPS).

### Minor Non-Blocking Defaults (Override Only If Needed)
- **Legacy class-activity routes (`GET /`, `POST /greetings`):** Default is to remove them (or gate behind `NODE_ENV !== 'production'`).
- **Project timestamps (`DEMO_DAY = '2026-11-12'`):** Default is to switch `updatedAt` / `lastOpenedAt` to real current ISO dates.
