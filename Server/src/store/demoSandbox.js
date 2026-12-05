const config = require('../config');
const { newSessionId } = require('../lib/ids');
const { ApiError } = require('../lib/errors');

// Ephemeral in-memory playground strictly for public Demo mode (`POST /api/auth/demo`).
// Demo users and seeded records never touch MongoDB; refreshing or resetting clears only this sandbox.
const sessions = new Map();

const emptySandbox = (id) => ({
  id,
  createdAt: Date.now(),
  lastSeenAt: Date.now(),
  userId: null,
  users: [],
  projects: [],
  milestones: [],
  tasks: [],
  requirements: [],
  files: [],
  changes: [],
});

function createSession() {
  sweep();
  if (sessions.size >= config.MAX_SESSIONS) throw new ApiError(503, 'SERVER_BUSY', 'The demo server is busy. Try again in a few minutes.');
  const id = newSessionId();
  const sandbox = emptySandbox(id);
  sessions.set(id, sandbox);
  return sandbox;
}

/** Returns a live demo sandbox and refreshes its idle timer, or null when unknown or expired. */
function getSession(id) {
  const sandbox = typeof id === 'string' ? sessions.get(id) : undefined;
  if (!sandbox) return null;
  if (Date.now() - sandbox.lastSeenAt > config.SESSION_TTL_MS) {
    sessions.delete(id);
    return null;
  }
  sandbox.lastSeenAt = Date.now();
  return sandbox;
}

const deleteSession = (id) => sessions.delete(id);

function sweep() {
  const now = Date.now();
  for (const [id, sandbox] of sessions) if (now - sandbox.lastSeenAt > config.SESSION_TTL_MS) sessions.delete(id);
}

let timer = null;
function startSweeper() {
  if (timer) return;
  timer = setInterval(sweep, config.SWEEP_INTERVAL_MS);
  timer.unref();
}

const sessionCount = () => sessions.size;

module.exports = { createSession, getSession, deleteSession, sweep, startSweeper, sessionCount };
