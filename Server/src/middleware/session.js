const config = require('../config');
const { ApiError } = require('../lib/errors');
const { Session, User } = require('../models');
const demoSandbox = require('../store/demoSandbox');

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: config.COOKIE_SAME_SITE,
    secure: config.COOKIE_SECURE,
    path: '/',
    maxAge: config.SESSION_TTL_MS,
  };
}

/**
 * Resolves either:
 * 1) an in-memory demo playground session (via X-Session-Id), or
 * 2) a persistent MongoDB session (via HttpOnly tsumugi_sid cookie).
 */
async function resolveSession(req, res, next) {
  const demoId = req.get('X-Session-Id');
  if (demoId) {
    const sandbox = demoSandbox.getSession(demoId);
    if (!sandbox) {
      throw new ApiError(410, 'SESSION_EXPIRED', 'This demo session has expired. Reload to start a new one.');
    }
    req.isDemo = true;
    req.sandbox = sandbox;
    req.dbSession = null;
    return next();
  }

  req.isDemo = false;
  req.sandbox = null;

  const cookieId = req.cookies?.[config.SESSION_COOKIE_NAME];
  if (!cookieId || typeof cookieId !== 'string') {
    req.dbSession = null;
    return next();
  }

  const dbSession = await Session.findOneAndUpdate(
    { id: cookieId },
    { $set: { lastSeenAt: new Date() } },
    { new: true },
  ).lean();

  if (!dbSession) {
    res.clearCookie(config.SESSION_COOKIE_NAME, { path: '/' });
    req.dbSession = null;
    return next();
  }

  req.dbSession = dbSession;
  return next();
}

/** Requires a logged-in user (either in demoSandbox or MongoDB) and attaches req.user. */
async function requireUser(req, res, next) {
  if (req.isDemo) {
    const user = req.sandbox.users.find((u) => u.id === req.sandbox.userId);
    if (!user) throw new ApiError(401, 'AUTH_REQUIRED', 'Log in to continue.');
    req.user = user;
    return next();
  }

  if (!req.dbSession?.userId) {
    throw new ApiError(401, 'AUTH_REQUIRED', 'Log in to continue.');
  }

  const user = await User.findOne({ id: req.dbSession.userId }).lean();
  if (!user) {
    await Session.deleteOne({ id: req.dbSession.id });
    res.clearCookie(config.SESSION_COOKIE_NAME, { path: '/' });
    throw new ApiError(401, 'AUTH_REQUIRED', 'Log in to continue.');
  }

  req.user = user;
  return next();
}

module.exports = { cookieOptions, resolveSession, requireUser };
