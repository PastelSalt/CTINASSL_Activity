const { Router } = require('express');
const { resolveSession, requireUser } = require('../middleware/session');
const { COLLECTIONS, mine, publicRecord } = require('../lib/records');
const { COLLECTION_MODELS } = require('../models');

const router = Router();

// One snapshot with every record the workspace screens need, in the same shape as the client fixtures.
router.get('/workspace', resolveSession, requireUser, async (req, res) => {
  if (req.isDemo) {
    const out = {};
    for (const key of COLLECTIONS) out[key] = mine(req.sandbox, key, req.user.id).map(publicRecord);
    return res.json(out);
  }

  const results = await Promise.all(
    COLLECTIONS.map((key) => COLLECTION_MODELS[key].find({ userId: req.user.id }).lean()),
  );
  const out = {};
  COLLECTIONS.forEach((key, index) => {
    out[key] = results[index].map(publicRecord);
  });
  return res.json(out);
});

module.exports = router;
