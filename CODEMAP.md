# Code Map

This document is the maintained index of the current codebase. Update it when files, responsibilities, dependencies, routes, or data flows change.

## Top-level

| Path | Responsibility |
| --- | --- |
| `README.md` | Project overview, setup, scripts, and documentation links |
| `PROJECT-SPECS.md` | Product requirements and target architecture |
| `RESEARCH.md` | UX research behind the workspace restructure (its recommendations are implemented in PLAN-A-04 Revision 3) |
| `CONTEXT.md` | Portable handoff: routes, decisions, known gaps, next steps |
| `INSTRUCTIONS.md` | Repository-wide documentation and development rules |
| `LOG.md` | Chronological record of repository actions |
| `CODEMAP.md` | Current developer and agent index |
| `docs/plan/frontend/PLAN-A-01.md` | Landing page and shared client foundations plan (Revision 2, implemented, plus the visual redesign and scroll motion pass) |
| `docs/plan/frontend/PLAN-A-02.md` | Legal policy pages plan (Revision 2, implemented: Markdown-sourced content, contents/anchors, publishing safeguards, motion pass) |
| `docs/plan/frontend/PLAN-A-03.md` | Sign-up, login, and recovery pages plan (Revision 2, implemented: demo mode, recovery pages, presentation states, motion pass) |
| `docs/plan/frontend/PLAN-A-04.md` | Individual workspace structure and UI plan (Revision 3, implemented: workspace types, five-destination navigation, project hub, small vocabulary, scaffolding separated; section 19 lists later changes) |
| `docs/plan/frontend/PLAN-A-04A.md` | Home (`/home`): what to do today |
| `docs/plan/frontend/PLAN-A-04B.md` | Projects (`/projects`): list and timeline, template picker |
| `docs/plan/frontend/PLAN-A-04C.md` | Project page (`/projects/:projectId`): Overview, Work, Specs, Files, History |
| `docs/plan/frontend/PLAN-A-04D.md` | Work and milestones: tasks grouped by milestone, timeline |
| `docs/plan/frontend/PLAN-A-04E.md` | Tasks (`/tasks`): Today, Upcoming, Calendar, All |
| `docs/plan/frontend/PLAN-A-04F.md` | Specs: requirements (project tab); the coverage matrix is not built |
| `docs/plan/frontend/PLAN-A-04G.md` | Library (`/library`) and project Files: merged files and documents |
| `docs/plan/frontend/PLAN-A-04H.md` | History: changes feed and compare (project tab) |
| `docs/plan/frontend/PLAN-A-04I.md` | Documents: Markdown reader inside Library and Files |
| `docs/plan/frontend/PLAN-A-04J.md` | Insights (`/insights`): three honest numbers |
| `docs/plan/frontend/PLAN-A-04K.md` | Account (`/account`): profile, preferences, appearance, privacy, developer tools (one page of cards) |
| `docs/plan/frontend/PLAN-A-04L.md` | Quick add, project templates, first run, and command palette |
| `docs/testing/ux-walkthrough-checklist.md` | Checklist for the keyboard, screen-reader, zoom, motion, and first-impression checks that need a person |
| `docs/plan/frontend/PLAN-A-05.md` | UX plan (planning only): standards review, findings S1 to S11, backlog W1 to W19, decisions X1 to X8, testing plan |
| `docs/plan/backend/PLAN-B-00.md` | Backend master plan (superseded storage model): session-scoped in-memory API |
| `docs/plan/backend/AUDIT-B-01.md` | Backend audit of the in-memory `Server/` implementation prior to MongoDB integration |
| `docs/plan/backend/PLAN-B-01.md` | MongoDB & MongoDB Compass integration plan (implemented): persistent DB accounts + in-memory demo playground |
| `docs/` | Draft legal policies for owner/legal review, and `individual-workspace-guide.md` (user guide, rendered at `/help`) |
| `docs/plan/frontend/` | Frontend plan-A documents for landing, legal, auth, authenticated workspace, and protected user pages |
| `docs/plan/backend/` | Backend audit and plan-B documents |
| `Server/` | Express 5 API with local MongoDB persistence (real users) and in-memory demo playground |
| `client/` | React + Vite application |

## Server

Express 5 API (`Server/`). Real registered accounts and workspace records persist in MongoDB (`tsumugi`) using `HttpOnly` session cookies (`tsumugi_sid` backed by TTL-indexed `sessions`). Public demo mode (`POST /api/auth/demo`) runs in an isolated in-memory playground (`demoSandbox.js`, `X-Session-Id`) with zero database contact. Planned and specified in [PLAN-B-01](docs/plan/backend/PLAN-B-01.md).

| Path | Responsibility |
| --- | --- |
| `Server/.env.example` | Environment variable template (`MONGODB_URI`, `MONGODB_TEST_URI`, `PORT`, cookie/CORS/proxy settings) |
| `Server/server.js` | Entry point: validates config, requires MongoDB connection on startup, listens on `PORT` (default 8000), handles graceful shutdown |
| `Server/scripts/sync-indexes.js` | Syncs Mongoose indexes across all 8 collections (`npm run db:indexes`) |
| `Server/src/app.js` | `createApp()`: `helmet`, optional `cors`, `cookie-parser`, JSON parsing, `/api/auth` rate limit, `/api` router, JSON 404, error handler |
| `Server/src/config.js` | Loads `Server/.env` via `dotenv`; exports MongoDB URIs, cookie/CORS/proxy flags, and limits |
| `Server/src/db/connect.js` | `connectDb()`, `disconnectDb()`, and `isDbReady()` |
| `Server/src/models/` | 8 Mongoose models (`User`, `Session`, `Project`, `Milestone`, `Task`, `Requirement`, `File`, `Change`) + `COLLECTION_MODELS` |
| `Server/src/store/demoSandbox.js` | Ephemeral in-memory sandboxes strictly for public Demo mode: create, get and touch, delete, idle sweep |
| `Server/src/store/seed.js`, `seed-data.json` | Starter workspace copied exclusively into `demoSandbox` for public Demo mode |
| `Server/src/middleware/session.js` | `resolveSession` (cookie -> MongoDB `Session`, or `X-Session-Id` -> `demoSandbox`) and `requireUser` |
| `Server/src/lib/` | `errors.js` (`ApiError` + Mongoose/MongoDB error mapping), `validate.js`, `password.js` (async scrypt), `ids.js`, `records.js` (ownership, serialization, cascade deletes) |
| `Server/src/routes/` | `health` (reports DB state), `sessions`, `auth`, `account`, `workspace`, `projects`, `tasks` |
| `Server/test/api.test.js` | `node --test` end-to-end suite running against `MONGODB_TEST_URI` (`tsumugi_test`) |

## Client

| Path | Responsibility |
| --- | --- |
| `client/package.json` | React, Vite, ESLint, GSAP, Lenis, Lucide, Fredoka font dependencies and npm scripts |
| `client/README.md` | Client commands and conventions |
| `client/index.html` | Browser document shell and Vite entry reference |
| `client/vite.config.js` | Vite configuration with the React plugin |
| `client/eslint.config.js` | ESLint flat configuration for JavaScript and JSX |
| `client/scripts/check-legal.mjs` | Pre-build check for unresolved placeholders in the legal Markdown (`npm run check:legal`); fails only when `LEGAL_STATUS` is `published` |
| `client/src/main.jsx` | React bootstrap; loads Fredoka (latin 400/700) and base/public styles; mounts `App` |
| `client/src/App.jsx` | Route table with lazy-loaded route chunks, Suspense fallback, link interception, workspace path list, redirects from the old workspace paths, unknown-route handling |
| `client/src/app/router.js` | Minimal history-API router: `useLocation`, `navigate`, same-origin link interception, focus-after-navigation flag |
| `client/src/hooks/` | `usePageMeta` (title/description/robots + heading focus), `usePreviewState` (`?preview=` demo states), `useQueryParam` (view, filter, and selection in the URL), `useMediaQuery` |
| `client/src/lib/markdown.jsx` | Small Markdown parser/renderer (no raw HTML) used by the legal pages, the Help page, and the document reader |
| `client/src/lib/api.js` | `fetch` wrapper for `/api`: `credentials: 'include'` for `HttpOnly` cookie sessions, optional `X-Session-Id` for demo mode, `ApiError` |
| `client/src/lib/auth.js` | Auth state (`useAuth`), `bootstrapSession` (calls `GET /api/auth/me` on reload), `register`, `login`, `demoLogin`, `logout`, `updateAccount`, `deleteAccount`, `resetDemo` |
| `client/src/app/WorkspaceGate.jsx`, `DemoEntry.jsx` | Route guard that loads the workspace snapshot; `/demo` entry that logs in the demo user |
| `client/src/lib/keys.js` | OS-aware keyboard labels (Ctrl or Cmd) |
| `client/src/lib/pointerFx.js` | Shared pointer effects (cursor, parallax) for landing, auth, and legal pages |
| `client/src/components/motion/` | `Motion.jsx`: shared word-reveal and depth components |
| `client/src/components/public/` | `PublicHeader` (landing and compact), `PublicFooter` (full and compact), shared legal link list |
| `client/src/components/forms/` | Presentation-only form pieces (`TextField`, `PasswordField`, `Checkbox`, `FormBanner`, `StatusPanel`) and `PreviewDialog` |
| `client/src/pages/landing/` | `LandingPage.jsx` and `landingMotion.js` (Lenis smooth scroll, GSAP/ScrollTrigger scenes, page-thread, pointer effects) |
| `client/src/pages/NotFoundPage.jsx` | 404 page for unknown routes |
| `client/src/pages/legal/` | Policy pages rendered from `docs/*.md` (`?raw`), `legalMeta.js` (`LEGAL_STATUS`, document labels, storage inventory), `legalMotion.js` |
| `client/src/pages/auth/` | `AuthShell`, `AuthArt`, `authMotion.js`, login/register (`AuthPage`, wired to the API with server errors mapped onto the existing banners and field errors), forgot/reset (`RecoveryPage`) and route wrappers; demo mode and previewable states |
| `client/src/pages/workspace/` | Individual demo workspace (PLAN-A-04 Revision 3). `WorkspaceApp.jsx` (entry; lazy pages in a persistent shell), `WorkspaceShell.jsx` (rail with Quick add and five destinations, top bar with palette trigger and account menu, mobile bar with centre add button, developer-tools bar), `WorkspaceProvider.jsx` (preview dialog, Quick add / palette / new-project state, `q` and Ctrl/Cmd+K shortcuts), `context.js`, `nav.js`, `useWorkspaceMotion.js`. The account menu (Account, Help, developer tools, legal links) is at the bottom of the rail; the top bar has search and due-today and overdue chips; there is no footer |
| `client/src/pages/workspace/pages/` | Home, Tasks (Today / Upcoming / Calendar / All), Projects, Project (Overview / Work / Specs / Files / History), Library (with document reader), Insights, Account, Help (renders `docs/individual-workspace-guide.md`) |
| `client/src/pages/workspace/quickadd/` | `QuickAdd.jsx`, `parse.js` (#project, day words, !), `CommandPalette.jsx`, `NewProjectDialog.jsx` (templates), `ShortcutsDialog.jsx` (`?`), `Modal.jsx` (native dialog shell), `RecordDialogs.jsx` (edit and delete dialogs for tasks and projects); all lazy and saved through the API |
| `client/src/pages/workspace/components/` | Shared UI: `badges.jsx` (status, flags, due, relation chips, progress), `layout.jsx` (page header, view tabs, Filter popover, toolbar, stat strip, split layout, detail panel), `records.jsx` (task, milestone group, requirement, file, change rows and panels, lens block), `Timeline.jsx`, `CalendarView.jsx` (keyboard-navigable month), `DocReader.jsx`, `Toast.jsx` (Undo message), `states.jsx` |
| `client/src/pages/workspace/data/` | `fixtures.js` (one-person sample records with IDs and relationships), `store.js` (workspace snapshot from the API; task, project create, edit, delete writes; task edits with a 20-step undo history that also reverts on the server; toast state), `actions.js` (task actions: done, status, tomorrow, date, blocked, priority), `templates.js`, `selectors.js` (all derived numbers), `status.js` (one small status vocabulary), `kinds.js`, `format.js` (fixed demo date) |
| `client/src/styles/` | `base.css` (tokens including control border, tone, role, motion, and the dark palette applied by the workspace theme setting; buttons; shared), `public.css` (compact header/footer, 404), `landing.css`, `auth.css`, `forms.css`, `policy.css`, `motion.css` (shared motion styles), `workspace.css` (workspace tokens, shell, shared components, dialogs), `workspace-pages.css` (page layouts, calendar, help); route stylesheets load with their route chunk |
| `client/src/assets/` | Bundled static assets used by the client |
| `client/public/` | Static files served from the site root |

## Draft legal documents

| Path | Responsibility |
| --- | --- |
| `docs/privacy-policy.md` | Draft Privacy Policy / Privacy Notice |
| `docs/terms-of-service.md` | Draft Terms of Service / Terms and Conditions |
| `docs/cookie-and-local-storage-policy.md` | Draft Cookie & Local Storage Policy |
| `docs/individual-workspace-guide.md` | User guide for the individual workspace; imported by `pages/workspace/pages/HelpPage.jsx` with `?raw` |

## Runtime flow

```text
client/index.html
  -> client/src/main.jsx (fonts, base.css, public.css)
    -> client/src/App.jsx (useLocation + lazy route chunks)
      -> pages/landing | pages/auth | pages/legal | pages/workspace | pages/NotFoundPage
         (each imports its own stylesheet from src/styles/)
```

Vite serves the client during development and bundles the client into `client/dist` for production. In-app links navigate without reloading the document. On load, `main.jsx` calls `bootstrapSession()` (`src/lib/auth.js`), which creates a server session through `src/lib/api.js`; the id is kept in memory only. Workspace routes render through `src/app/WorkspaceGate.jsx`, which redirects to `/login` without a user and loads the snapshot into `data/store.js`. `/demo` (`src/app/DemoEntry.jsx`) logs in the seeded demo user. Vite proxies `/api` to `http://localhost:8000`.

## Current gaps

- Authentication is real but demo-grade: accounts live in server memory for one browser session; there is no persistence, TLS, rate limiting, lockout, or password recovery (those pages stay preview-only).
- Projects and tasks (and the account) can be created, changed, and deleted through the API. Milestones, requirements, files, and changes are seeded and read-only; there is no upload or export.
- Legal pages remain drafts (`LEGAL_STATUS = 'draft'`, `noindex`) pending owner and legal review; the build warns about unresolved placeholders.
- Not built from the workspace plans: Account view tabs, `workspaceId` and `canAccess()` in the fixtures, and a task row menu (task and project edit and delete are in the detail panel and project header).
- Not yet done: user testing, a screen-reader pass, reduced-motion review, and checks at 390 and 1536px.
- No team workspace exists; it is a planned, separate workspace type.
- The server is not deployment-ready by design (PLAN-B-00 section 9).
