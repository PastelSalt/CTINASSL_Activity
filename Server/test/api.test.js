process.env.NODE_ENV = 'test';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const { connectDb, disconnectDb } = require('../src/db/connect');
const { ALL_MODELS, User, Project, Task, Session } = require('../src/models');
const { createApp } = require('../src/app');

let server;
let base;

async function resetDb() {
  await Promise.all(ALL_MODELS.map((Model) => Model.deleteMany({})));
}

before(async () => {
  await connectDb(config.MONGODB_TEST_URI);
  await resetDb();
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

beforeEach(async () => {
  await resetDb();
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await resetDb();
  await disconnectDb();
});

function extractCookie(res, existingCookie) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return existingCookie;
  const pair = setCookie.split(';')[0];
  if (pair.endsWith('=')) return null;
  return pair;
}

async function call(method, path, { cookie, sid, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  if (sid) headers['X-Session-Id'] = sid;
  const res = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return {
    status: res.status,
    json: text ? JSON.parse(text) : null,
    cookie: extractCookie(res, cookie),
  };
}

const PASSWORD = 'Correct-Horse-9';
const registration = (over = {}) => ({
  name: 'Mira',
  email: 'mira@example.com',
  password: PASSWORD,
  passwordConfirmation: PASSWORD,
  agreement: true,
  ...over,
});

async function registered(over) {
  const res = await call('POST', '/auth/register', { body: registration(over) });
  assert.equal(res.status, 201);
  assert.ok(res.cookie);
  return res.cookie;
}

test('health, JSON 404, and malformed JSON', async () => {
  assert.deepEqual((await call('GET', '/health')).json, { ok: true, db: 'connected' });
  const missing = await call('GET', '/nope');
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error.code, 'NOT_FOUND');
  const res = await fetch(`${base}/sessions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(res.status, 400);
});

test('auth guards require cookie or demo session', async () => {
  const me = await call('GET', '/auth/me');
  assert.equal(me.status, 401);
  assert.equal(me.json.error.code, 'AUTH_REQUIRED');
  assert.equal((await call('GET', '/workspace')).status, 401);
  assert.equal((await call('GET', '/auth/me', { sid: 'deadbeef' })).status, 410);
});

test('register starts clean/empty, validates, persists across login and me', async () => {
  const weak = await call('POST', '/auth/register', {
    body: registration({ password: 'short', passwordConfirmation: 'short', agreement: false, email: 'bad' }),
  });
  assert.equal(weak.status, 400);
  assert.equal(weak.json.error.code, 'VALIDATION_FAILED');
  assert.ok(weak.json.error.fields.password && weak.json.error.fields.email && weak.json.error.fields.agreement);

  const mismatch = await call('POST', '/auth/register', { body: registration({ passwordConfirmation: 'Different-Pass-1' }) });
  assert.ok(mismatch.json.error.fields.passwordConfirmation);

  const ok = await call('POST', '/auth/register', { body: registration() });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.user.email, 'mira@example.com');
  assert.equal(JSON.stringify(ok.json).includes('passwordHash'), false);
  assert.ok(ok.cookie);

  // Clean account: zero seeded projects/tasks in workspace
  const ws = await call('GET', '/workspace', { cookie: ok.cookie });
  assert.equal(ws.status, 200);
  assert.deepEqual(ws.json.projects, []);
  assert.deepEqual(ws.json.tasks, []);

  // Cookie restores session on /auth/me (simulates browser refresh)
  assert.equal((await call('GET', '/auth/me', { cookie: ok.cookie })).json.user.name, 'Mira');

  const dupe = await call('POST', '/auth/register', { body: registration({ email: 'MIRA@example.com' }) });
  assert.equal(dupe.status, 409);
  assert.equal(dupe.json.error.code, 'EMAIL_TAKEN');

  const loggedOut = await call('POST', '/auth/logout', { cookie: ok.cookie });
  assert.equal(loggedOut.status, 204);
  assert.equal((await call('GET', '/auth/me', { cookie: ok.cookie })).status, 401);

  const wrong = await call('POST', '/auth/login', { body: { email: 'mira@example.com', password: 'Wrong-Pass-123' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.json.error.code, 'INVALID_CREDENTIALS');

  const unknown = await call('POST', '/auth/login', { body: { email: 'nobody@example.com', password: PASSWORD } });
  assert.equal(unknown.json.error.message, wrong.json.error.message);

  const good = await call('POST', '/auth/login', { body: { email: ' Mira@Example.com ', password: PASSWORD } });
  assert.equal(good.status, 200);
  assert.ok(good.cookie);
  assert.equal((await call('GET', '/auth/me', { cookie: good.cookie })).json.user.email, 'mira@example.com');
});

test('public demo playground is seeded in memory and never touches MongoDB', async () => {
  const demo = await call('POST', '/auth/demo');
  assert.equal(demo.status, 200);
  assert.ok(demo.json.sessionId);
  const sid = demo.json.sessionId;

  const ws = await call('GET', '/workspace', { sid });
  assert.equal(ws.status, 200);
  assert.ok(ws.json.projects.length >= 5 && ws.json.tasks.length >= 10);

  const created = await call('POST', '/projects', { sid, body: { name: 'Demo-only project' } });
  assert.equal(created.status, 201);

  // Zero documents written to MongoDB for demo mode
  assert.equal(await User.countDocuments({}), 0);
  assert.equal(await Project.countDocuments({}), 0);
  assert.equal(await Task.countDocuments({}), 0);
  assert.equal(await Session.countDocuments({}), 0);

  assert.equal((await call('DELETE', '/sessions/current', { sid })).status, 204);
  assert.equal((await call('GET', '/auth/me', { sid })).status, 410);
});

test('user records are isolated from other users in MongoDB', async () => {
  const cookieA = await registered();
  const cookieB = await registered({ email: 'ren@example.com', name: 'Ren' });

  const created = await call('POST', '/projects', { cookie: cookieB, body: { name: 'Ren only' } });
  assert.equal(created.status, 201);

  assert.equal((await call('GET', `/projects/${created.json.project.id}`, { cookie: cookieA })).status, 404);
  assert.equal((await call('GET', '/projects', { cookie: cookieA })).json.projects.some((p) => p.name === 'Ren only'), false);
});

test('projects: create, read, update, merged date/phase validation, cascade delete', async () => {
  const cookie = await registered();
  const bad = await call('POST', '/projects', { cookie, body: { name: '' } });
  assert.equal(bad.status, 400);
  assert.ok(bad.json.error.fields.name);

  const created = await call('POST', '/projects', {
    cookie,
    body: {
      name: 'Zine two',
      kind: 'creative',
      category: 'Creative',
      start: '2026-12-01',
      end: '2027-01-15',
      milestones: [{ title: 'Outline locked', due: '2026-12-15' }],
      tasks: [{ title: 'Sketch cover' }, { title: 'Pick paper', due: null }],
    },
  });
  assert.equal(created.status, 201);
  const id = created.json.project.id;
  assert.equal(created.json.tasks.length, 2);
  assert.equal(created.json.milestones.length, 1);

  assert.equal((await call('GET', `/projects/${id}`, { cookie })).json.project.name, 'Zine two');
  const patched = await call('PATCH', `/projects/${id}`, { cookie, body: { name: 'Zine 2', status: 'Active', id: 'hacked', userId: 'x' } });
  assert.equal(patched.status, 200);
  assert.equal(patched.json.project.name, 'Zine 2');
  assert.equal(patched.json.project.id, id);

  // Merged PATCH validation: end before existing start, and phaseIndex out of bounds
  assert.equal((await call('PATCH', `/projects/${id}`, { cookie, body: { end: '2026-11-01' } })).status, 400);
  assert.equal((await call('PATCH', `/projects/${id}`, { cookie, body: { phaseIndex: 3 } })).status, 400);
  assert.equal((await call('PATCH', `/projects/${id}`, { cookie, body: { status: 'Bogus' } })).status, 400);
  assert.equal((await call('GET', '/projects', { cookie })).json.projects.find((p) => p.id === id).status, 'Active');

  assert.equal((await call('DELETE', `/projects/${id}`, { cookie })).status, 204);
  assert.equal((await call('GET', `/projects/${id}`, { cookie })).status, 404);
  const ws = await call('GET', '/workspace', { cookie });
  assert.equal(ws.json.tasks.some((t) => t.projectId === id), false);
  assert.equal(ws.json.milestones.some((m) => m.projectId === id), false);
});

test('tasks: create, read, update, filter, milestone check, delete', async () => {
  const cookie = await registered();
  const p1 = (await call('POST', '/projects', { cookie, body: { name: 'Alpha', milestones: [{ title: 'M1' }] } })).json;
  const p2 = (await call('POST', '/projects', { cookie, body: { name: 'Beta', milestones: [{ title: 'M2' }] } })).json;
  const projectId = p1.project.id;
  const otherMilestoneId = p2.milestones[0].id;

  assert.equal((await call('POST', '/tasks', { cookie, body: { title: 'X', projectId: 'missing' } })).status, 404);
  assert.equal((await call('POST', '/tasks', { cookie, body: { projectId } })).status, 400);
  assert.equal((await call('POST', '/tasks', { cookie, body: { title: 'X', projectId, due: '12/11' } })).status, 400);

  const created = await call('POST', '/tasks', { cookie, body: { title: ' Write intro ', projectId, due: '2026-12-20' } });
  assert.equal(created.status, 201);
  const id = created.json.task.id;
  assert.equal(created.json.task.title, 'Write intro');
  assert.equal(created.json.task.status, 'To do');

  assert.equal((await call('GET', `/tasks/${id}`, { cookie })).json.task.due, '2026-12-20');
  const patched = await call('PATCH', `/tasks/${id}`, { cookie, body: { status: 'Done', due: null, priority: 'high', notes: 'ok' } });
  assert.equal(patched.status, 200);
  assert.deepEqual([patched.json.task.status, patched.json.task.due, patched.json.task.priority], ['Done', null, 'high']);
  assert.equal((await call('PATCH', `/tasks/${id}`, { cookie, body: { status: 'Finished' } })).status, 400);
  assert.equal((await call('PATCH', `/tasks/${id}`, { cookie, body: { milestoneId: otherMilestoneId } })).status, 400);

  const done = await call('GET', `/tasks?projectId=${projectId}&status=Done`, { cookie });
  assert.ok(done.json.tasks.some((t) => t.id === id));

  assert.equal((await call('DELETE', `/tasks/${id}`, { cookie })).status, 204);
  assert.equal((await call('GET', `/tasks/${id}`, { cookie })).status, 404);
  assert.equal((await call('DELETE', `/tasks/${id}`, { cookie })).status, 404);
});

test('account: update, conflict, delete removes user, sessions, and records', async () => {
  await registered();
  const cookieOther = await registered({ email: 'other@example.com', name: 'Other' });
  await call('POST', '/projects', { cookie: cookieOther, body: { name: 'Other project' } });

  assert.equal((await call('PATCH', '/account', { cookie: cookieOther, body: { name: 'Other K.' } })).json.user.name, 'Other K.');
  assert.equal((await call('PATCH', '/account', { cookie: cookieOther, body: { email: 'nope' } })).status, 400);

  const clash = await call('PATCH', '/account', { cookie: cookieOther, body: { email: 'mira@example.com' } });
  assert.equal(clash.status, 409);

  assert.equal((await call('DELETE', '/account', { cookie: cookieOther })).status, 204);
  assert.equal((await call('GET', '/auth/me', { cookie: cookieOther })).status, 401);
  const relogin = await call('POST', '/auth/login', { body: { email: 'other@example.com', password: PASSWORD } });
  assert.equal(relogin.status, 401);
});
