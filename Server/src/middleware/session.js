const { ApiError } = require('../lib/errors');
const { getSession } = require('../store/sessions');

/** Reads X-Session-Id and attaches req.sandbox. */
function session(req, res, next) {
  const id = req.get('X-Session-Id');
  if (!id) throw new ApiError(401, 'SESSION_REQUIRED', 'Start a session first.');
  const sandbox = getSession(id);
  if (!sandbox) throw new ApiError(410, 'SESSION_EXPIRED', 'This session has expired. Reload to start a new one.');
  req.sandbox = sandbox;
  next();
}

/** Requires a logged-in user on the session and attaches req.user. */
function requireUser(req, res, next) {
  const user = req.sandbox.users.find((u) => u.id === req.sandbox.userId);
  if (!user) throw new ApiError(401, 'AUTH_REQUIRED', 'Log in to continue.');
  req.user = user;
  next();
}

module.exports = { session, requireUser };
