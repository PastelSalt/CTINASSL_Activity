// Limits for the session-scoped demo backend (PLAN-B-00 sections 4.1 and 5.4).
module.exports = {
  PORT: Number(process.env.PORT) || 8000,
  BODY_LIMIT: '100kb',
  SESSION_TTL_MS: 2 * 60 * 60 * 1000, // idle expiry
  SWEEP_INTERVAL_MS: 5 * 60 * 1000,
  MAX_SESSIONS: 500,
  MAX_PROJECTS_PER_USER: 100,
  MAX_TASKS_PER_USER: 500,
  MAX_USERS_PER_SESSION: 10,
};
