const { Router } = require('express');
const { isDbReady } = require('../db/connect');

const router = Router();

router.get('/health', (req, res) => {
  if (!isDbReady()) {
    return res.status(503).json({ ok: false, db: 'disconnected' });
  }
  return res.json({ ok: true, db: 'connected' });
});

module.exports = router;
