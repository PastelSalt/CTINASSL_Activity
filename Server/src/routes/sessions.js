const { Router } = require('express');
const config = require('../config');
const { Session } = require('../models');
const demoSandbox = require('../store/demoSandbox');
const { resolveSession } = require('../middleware/session');

const router = Router();

// Creates an ephemeral in-memory sandbox (used by demo playground clients).
router.post('/sessions', (req, res) => {
  const sandbox = demoSandbox.createSession();
  res.status(201).json({ sessionId: sandbox.id });
});

router.delete('/sessions/current', resolveSession, async (req, res) => {
  if (req.isDemo && req.sandbox) {
    demoSandbox.deleteSession(req.sandbox.id);
  } else if (req.dbSession) {
    await Session.deleteOne({ id: req.dbSession.id });
    res.clearCookie(config.SESSION_COOKIE_NAME, { path: '/' });
  } else {
    res.clearCookie(config.SESSION_COOKIE_NAME, { path: '/' });
  }
  res.status(204).end();
});

module.exports = router;
