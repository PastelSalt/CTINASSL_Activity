const { Router } = require('express');
const config = require('../config');
const { ApiError } = require('../lib/errors');
const { hashPassword, verifyPassword } = require('../lib/password');
const { newRecordId, newSessionId } = require('../lib/ids');
const { body, fail, passwordProblem, validateName, validateEmail, normalizeEmail } = require('../lib/validate');
const { publicUser } = require('../lib/records');
const { User, Session } = require('../models');
const demoSandbox = require('../store/demoSandbox');
const { seedWorkspace } = require('../store/seed');
const { cookieOptions, resolveSession, requireUser } = require('../middleware/session');

const router = Router();

// Used so an unknown email takes about as long as a wrong password.
let dummyPromise = null;
const getDummy = () => (dummyPromise ||= hashPassword('not-a-real-password'));

router.post('/auth/register', resolveSession, async (req, res) => {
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
  if (await User.exists({ email })) {
    throw new ApiError(409, 'EMAIL_TAKEN', 'That email is already in use.', { email: 'This email already has an account.' });
  }

  const creds = await hashPassword(raw.password);
  let user;
  try {
    user = await User.create({
      id: newRecordId('u'),
      name: String(raw.name).trim(),
      email,
      createdAt: new Date().toISOString(),
      ...creds,
    });
  } catch (err) {
    if (err.code === 11000 || err.cause?.code === 11000) {
      throw new ApiError(409, 'EMAIL_TAKEN', 'That email is already in use.', { email: 'This email already has an account.' });
    }
    throw err;
  }

  if (req.dbSession) await Session.deleteOne({ id: req.dbSession.id });
  const sid = newSessionId();
  await Session.create({ id: sid, userId: user.id });
  res.cookie(config.SESSION_COOKIE_NAME, sid, cookieOptions());
  res.status(201).json({ user: publicUser(user) });
});

router.post('/auth/login', resolveSession, async (req, res) => {
  const raw = body(req);
  const errors = {};
  if (typeof raw.email !== 'string' || !raw.email.trim()) errors.email = 'Enter your email address.';
  if (typeof raw.password !== 'string' || !raw.password) errors.password = 'Enter your password.';
  if (Object.keys(errors).length) throw fail(errors);

  const user = await User.findOne({ email: normalizeEmail(raw.email) }).select('+salt +passwordHash').lean();
  const ok = await verifyPassword(raw.password, user || (await getDummy()));
  if (!user || !ok) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password not recognized.');

  if (req.dbSession) await Session.deleteOne({ id: req.dbSession.id });
  const sid = newSessionId();
  await Session.create({ id: sid, userId: user.id });
  res.cookie(config.SESSION_COOKIE_NAME, sid, cookieOptions());
  res.json({ user: publicUser(user) });
});

router.post('/auth/logout', resolveSession, async (req, res) => {
  if (req.isDemo && req.sandbox) {
    req.sandbox.userId = null;
  } else {
    if (req.dbSession) await Session.deleteOne({ id: req.dbSession.id });
    res.clearCookie(config.SESSION_COOKIE_NAME, { path: '/' });
  }
  res.status(204).end();
});

router.get('/auth/me', resolveSession, requireUser, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// Public Demo playground: strictly in-memory, seeded from seed-data.json, zero MongoDB reads/writes.
router.post('/auth/demo', async (req, res) => {
  const existingId = req.get('X-Session-Id');
  let sandbox = existingId ? demoSandbox.getSession(existingId) : null;
  if (!sandbox) sandbox = demoSandbox.createSession();

  let user = sandbox.users.find((u) => u.email === 'demo@tsumugi.example');
  if (!user) {
    if (sandbox.users.length >= config.MAX_USERS_PER_SESSION) {
      throw new ApiError(409, 'LIMIT_REACHED', 'This demo session has reached its account limit.');
    }
    const creds = await hashPassword(newRecordId('demo') + newRecordId('pw'));
    user = {
      id: newRecordId('u'),
      name: 'Demo user',
      email: 'demo@tsumugi.example',
      createdAt: new Date().toISOString(),
      ...creds,
    };
    sandbox.users.push(user);
    seedWorkspace(sandbox, user.id);
  }
  sandbox.userId = user.id;
  res.json({ sessionId: sandbox.id, user: publicUser(user) });
});

module.exports = router;
