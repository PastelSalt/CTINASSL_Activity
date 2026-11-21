const { Router } = require('express');
const { session, requireUser } = require('../middleware/session');
const { COLLECTIONS, mine, publicRecord } = require('../lib/records');

const router = Router();

// One snapshot with every record the workspace screens need, in the same shape as the client fixtures.
router.get('/workspace', session, requireUser, (req, res) => {
  const out = {};
  for (const key of COLLECTIONS) out[key] = mine(req.sandbox, key, req.user.id).map(publicRecord);
  res.json(out);
});

module.exports = router;
