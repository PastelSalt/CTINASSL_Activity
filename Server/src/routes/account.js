const { Router } = require('express');
const { ApiError } = require('../lib/errors');
const { body, fail, validateName, validateEmail, normalizeEmail } = require('../lib/validate');
const { publicUser, removeUserRecords } = require('../lib/records');
const { session, requireUser } = require('../middleware/session');

const router = Router();
router.use('/account', session, requireUser);

router.get('/account', (req, res) => res.json({ user: publicUser(req.user) }));

router.patch('/account', (req, res) => {
  const raw = body(req);
  const errors = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(raw, k);
  if (has('name')) { const e = validateName(raw.name, 'display name'); if (e) errors.name = e; }
  if (has('email')) { const e = validateEmail(raw.email); if (e) errors.email = e; }
  if (Object.keys(errors).length) throw fail(errors);

  if (has('email')) {
    const email = normalizeEmail(raw.email);
    if (req.sandbox.users.some((u) => u.email === email && u.id !== req.user.id)) {
      throw new ApiError(409, 'EMAIL_TAKEN', 'That email is already in use.', { email: 'This email already has an account.' });
    }
    req.user.email = email;
  }
  if (has('name')) req.user.name = String(raw.name).trim();
  res.json({ user: publicUser(req.user) });
});

// Deletes the user and every record they own, then logs out.
router.delete('/account', (req, res) => {
  const { sandbox, user } = req;
  removeUserRecords(sandbox, user.id);
  sandbox.users = sandbox.users.filter((u) => u.id !== user.id);
  sandbox.userId = null;
  res.status(204).end();
});

module.exports = router;
