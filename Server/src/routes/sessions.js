const { Router } = require('express');
const { createSession, deleteSession } = require('../store/sessions');
const { session } = require('../middleware/session');

const router = Router();

router.post('/sessions', (req, res) => {
  const sandbox = createSession();
  res.status(201).json({ sessionId: sandbox.id });
});

router.delete('/sessions/current', session, (req, res) => {
  deleteSession(req.sandbox.id);
  res.status(204).end();
});

module.exports = router;
