const { Router } = require('express');
const config = require('../config');
const { ApiError } = require('../lib/errors');
const { body, fail, validateName, validateEmail, normalizeEmail } = require('../lib/validate');
const { publicUser, removeUserRecords, removeUserRecordsDb } = require('../lib/records');
const { User, Session } = require('../models');
const { resolveSession, requireUser } = require('../middleware/session');

const router = Router();
router.use('/account', resolveSession, requireUser);

router.get('/account', (req, res) => res.json({ user: publicUser(req.user) }));

router.patch('/account', async (req, res) => {
  const raw = body(req);
  const errors = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(raw, k);
  if (has('name')) { const e = validateName(raw.name, 'display name'); if (e) errors.name = e; }
  if (has('email')) { const e = validateEmail(raw.email); if (e) errors.email = e; }
  if (Object.keys(errors).length) throw fail(errors);

  if (req.isDemo) {
    if (has('email')) {
      const email = normalizeEmail(raw.email);
      if (req.sandbox.users.some((u) => u.email === email && u.id !== req.user.id)) {
        throw new ApiError(409, 'EMAIL_TAKEN', 'That email is already in use.', { email: 'This email already has an account.' });
      }
      req.user.email = email;
    }
    if (has('name')) req.user.name = String(raw.name).trim();
    return res.json({ user: publicUser(req.user) });
  }

  const updates = {};
  if (has('email')) {
    const email = normalizeEmail(raw.email);
    if (await User.exists({ email, id: { $ne: req.user.id } })) {
      throw new ApiError(409, 'EMAIL_TAKEN', 'That email is already in use.', { email: 'This email already has an account.' });
    }
    updates.email = email;
  }
  if (has('name')) updates.name = String(raw.name).trim();

  if (Object.keys(updates).length === 0) {
    return res.json({ user: publicUser(req.user) });
  }

  try {
    const updated = await User.findOneAndUpdate({ id: req.user.id }, { $set: updates }, { new: true }).lean();
    return res.json({ user: publicUser(updated || req.user) });
  } catch (err) {
    if (err.code === 11000 || err.cause?.code === 11000) {
      throw new ApiError(409, 'EMAIL_TAKEN', 'That email is already in use.', { email: 'This email already has an account.' });
    }
    throw err;
  }
});

// Deletes the user and every record they own, then logs out.
router.delete('/account', async (req, res) => {
  if (req.isDemo) {
    const { sandbox, user } = req;
    removeUserRecords(sandbox, user.id);
    sandbox.users = sandbox.users.filter((u) => u.id !== user.id);
    sandbox.userId = null;
    return res.status(204).end();
  }

  await removeUserRecordsDb(req.user.id);
  await Session.deleteMany({ userId: req.user.id });
  await User.deleteOne({ id: req.user.id });
  res.clearCookie(config.SESSION_COOKIE_NAME, { path: '/' });
  return res.status(204).end();
});

module.exports = router;
