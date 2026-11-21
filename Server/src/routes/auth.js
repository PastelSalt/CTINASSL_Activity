const { Router } = require('express');
const config = require('../config');
const { ApiError } = require('../lib/errors');
const { hashPassword, verifyPassword } = require('../lib/password');
const { newRecordId } = require('../lib/ids');
const { body, fail, passwordProblem, validateName, validateEmail, normalizeEmail } = require('../lib/validate');
const { publicUser } = require('../lib/records');
const { seedWorkspace } = require('../store/seed');
const { session, requireUser } = require('../middleware/session');

const router = Router();
router.use('/auth', session);

// Used so an unknown email takes about as long as a wrong password.
const DUMMY = hashPassword('not-a-real-password');

function addUser(sandbox, { name, email, password }) {
  if (sandbox.users.length >= config.MAX_USERS_PER_SESSION) throw new ApiError(409, 'LIMIT_REACHED', 'This demo session has reached its account limit.');
  const user = { id: newRecordId('u'), name, email, createdAt: new Date().toISOString(), ...hashPassword(password) };
  sandbox.users.push(user);
  seedWorkspace(sandbox, user.id);
  sandbox.userId = user.id;
  return user;
}

router.post('/auth/register', (req, res) => {
  const raw = body(req);
  const errors = {};
  const nameError = validateName(raw.name, 'display name');
  if (nameError) errors.name = nameError;
  const emailError = validateEmail(raw.email);
  if (emailError) errors.email = emailError;
  const passwordError = passwordProblem(raw.password);
  if (passwordError) errors.password = passwordError;
  else if (raw.passwordConfirmation !== raw.password) errors.passwordConfirmation = 'The passwords do not match.';
  if (raw.agreement !== true) errors.agreement = 'Accept the Terms of Service to continue.';
  if (Object.keys(errors).length) throw fail(errors);

  const email = normalizeEmail(raw.email);
  if (req.sandbox.users.some((u) => u.email === email)) {
    throw new ApiError(409, 'EMAIL_TAKEN', 'That email is already in use.', { email: 'This email already has an account.' });
  }
  const user = addUser(req.sandbox, { name: String(raw.name).trim(), email, password: raw.password });
  res.status(201).json({ user: publicUser(user) });
});

router.post('/auth/login', (req, res) => {
  const raw = body(req);
  const errors = {};
  if (typeof raw.email !== 'string' || !raw.email.trim()) errors.email = 'Enter your email address.';
  if (typeof raw.password !== 'string' || !raw.password) errors.password = 'Enter your password.';
  if (Object.keys(errors).length) throw fail(errors);

  const user = req.sandbox.users.find((u) => u.email === normalizeEmail(raw.email));
  const ok = verifyPassword(raw.password, user || DUMMY);
  if (!user || !ok) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password not recognized.');
  req.sandbox.userId = user.id;
  res.json({ user: publicUser(user) });
});

router.post('/auth/logout', (req, res) => {
  req.sandbox.userId = null;
  res.status(204).end();
});

router.get('/auth/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

// Backs "Continue as demo user": one seeded demo account per session, with a password nobody knows.
router.post('/auth/demo', (req, res) => {
  const sandbox = req.sandbox;
  let user = sandbox.users.find((u) => u.email === 'demo@tsumugi.example');
  if (!user) user = addUser(sandbox, { name: 'Demo user', email: 'demo@tsumugi.example', password: newRecordId('demo') + newRecordId('pw') });
  sandbox.userId = user.id;
  res.json({ user: publicUser(user) });
});

module.exports = router;
