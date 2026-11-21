const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

let server;
let base;

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

async function call(method, path, { sid, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(sid ? { 'X-Session-Id': sid } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const newSession = async () => (await call('POST', '/sessions')).json.sessionId;
const PASSWORD = 'Correct-Horse-9';
const registration = (over = {}) => ({ name: 'Mira', email: 'mira@example.com', password: PASSWORD, passwordConfirmation: PASSWORD, agreement: true, ...over });

async function registered(over) {
  const sid = await newSession();
  const res = await call('POST', '/auth/register', { sid, body: registration(over) });
  assert.equal(res.status, 201);
  return sid;
}

test('health, JSON 404, and malformed JSON', async () => {
  assert.deepEqual((await call('GET', '/health')).json, { ok: true });
  const missing = await call('GET', '/nope');
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error.code, 'NOT_FOUND');
  const res = await fetch(`${base}/sessions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(res.status, 400);
});

test('session and auth guards', async () => {
  assert.equal((await call('GET', '/auth/me')).status, 401);
  assert.equal((await call('GET', '/auth/me', { sid: 'deadbeef' })).status, 410);
  const sid = await newSession();
  const me = await call('GET', '/auth/me', { sid });
  assert.equal(me.status, 401);
  assert.equal(me.json.error.code, 'AUTH_REQUIRED');
  assert.equal((await call('GET', '/workspace', { sid })).status, 401);
});

test('register validation, duplicates, login, logout', async () => {
  const sid = await newSession();
  const weak = await call('POST', '/auth/register', { sid, body: registration({ password: 'short', passwordConfirmation: 'short', agreement: false, email: 'bad' }) });
  assert.equal(weak.status, 400);
  assert.equal(weak.json.error.code, 'VALIDATION_FAILED');
  assert.ok(weak.json.error.fields.password && weak.json.error.fields.email && weak.json.error.fields.agreement);
  const mismatch = await call('POST', '/auth/register', { sid, body: registration({ passwordConfirmation: 'Different-Pass-1' }) });
  assert.ok(mismatch.json.error.fields.passwordConfirmation);

  const ok = await call('POST', '/auth/register', { sid, body: registration() });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.user.email, 'mira@example.com');
  assert.equal(JSON.stringify(ok.json).includes('passwordHash'), false);
  assert.equal((await call('GET', '/auth/me', { sid })).json.user.name, 'Mira');

  const dupe = await call('POST', '/auth/register', { sid, body: registration({ email: 'MIRA@example.com' }) });
  assert.equal(dupe.status, 409);
  assert.equal(dupe.json.error.code, 'EMAIL_TAKEN');

  assert.equal((await call('POST', '/auth/logout', { sid })).status, 204);
  assert.equal((await call('GET', '/auth/me', { sid })).status, 401);
  const wrong = await call('POST', '/auth/login', { sid, body: { email: 'mira@example.com', password: 'Wrong-Pass-123' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.json.error.code, 'INVALID_CREDENTIALS');
  const unknown = await call('POST', '/auth/login', { sid, body: { email: 'nobody@example.com', password: PASSWORD } });
  assert.equal(unknown.json.error.message, wrong.json.error.message);
  const good = await call('POST', '/auth/login', { sid, body: { email: ' Mira@Example.com ', password: PASSWORD } });
  assert.equal(good.status, 200);
});

test('demo login is seeded', async () => {
  const sid = await newSession();
  assert.equal((await call('POST', '/auth/demo', { sid })).status, 200);
  const ws = await call('GET', '/workspace', { sid });
  assert.ok(ws.json.projects.length >= 5 && ws.json.tasks.length >= 10);
});

test('accounts are isolated between sessions and between users', async () => {
  const a = await registered();
  const b = await newSession();
  assert.equal((await call('POST', '/auth/login', { sid: b, body: { email: 'mira@example.com', password: PASSWORD } })).status, 401);

  const ws = await call('GET', '/workspace', { sid: a });
  assert.ok(ws.json.projects.some((p) => p.id === 'project-garden'));
  assert.equal(JSON.stringify(ws.json).includes('userId'), false);

  // second user in the same session cannot see the first user's records
  await call('POST', '/auth/logout', { sid: a });
  const second = await call('POST', '/auth/register', { sid: a, body: registration({ email: 'ren@example.com', name: 'Ren' }) });
  assert.equal(second.status, 201);
  const created = await call('POST', '/projects', { sid: a, body: { name: 'Ren only' } });
  await call('POST', '/auth/logout', { sid: a });
  await call('POST', '/auth/login', { sid: a, body: { email: 'mira@example.com', password: PASSWORD } });
  assert.equal((await call('GET', `/projects/${created.json.project.id}`, { sid: a })).status, 404);
  assert.equal((await call('GET', '/projects', { sid: a })).json.projects.some((p) => p.name === 'Ren only'), false);
});

test('projects: create, read, update, list, delete with cascade', async () => {
  const sid = await registered();
  const bad = await call('POST', '/projects', { sid, body: { name: '' } });
  assert.equal(bad.status, 400);
  assert.ok(bad.json.error.fields.name);

  const created = await call('POST', '/projects', {
    sid,
    body: { name: 'Zine two', kind: 'creative', category: 'Creative', milestones: [{ title: 'Outline locked', due: '2026-12-15' }], tasks: [{ title: 'Sketch cover' }, { title: 'Pick paper', due: null }] },
  });
  assert.equal(created.status, 201);
  const id = created.json.project.id;
  assert.equal(created.json.tasks.length, 2);
  assert.equal(created.json.milestones.length, 1);

  assert.equal((await call('GET', `/projects/${id}`, { sid })).json.project.name, 'Zine two');
  const patched = await call('PATCH', `/projects/${id}`, { sid, body: { name: 'Zine 2', status: 'Active', id: 'hacked', userId: 'x' } });
  assert.equal(patched.status, 200);
  assert.equal(patched.json.project.name, 'Zine 2');
  assert.equal(patched.json.project.id, id);
  assert.equal((await call('PATCH', `/projects/${id}`, { sid, body: { status: 'Bogus' } })).status, 400);
  assert.equal((await call('GET', '/projects', { sid })).json.projects.find((p) => p.id === id).status, 'Active');

  assert.equal((await call('DELETE', `/projects/${id}`, { sid })).status, 204);
  assert.equal((await call('GET', `/projects/${id}`, { sid })).status, 404);
  const ws = await call('GET', '/workspace', { sid });
  assert.equal(ws.json.tasks.some((t) => t.projectId === id), false);
  assert.equal(ws.json.milestones.some((m) => m.projectId === id), false);

  // seeded project cascades too
  assert.equal((await call('DELETE', '/projects/project-garden', { sid })).status, 204);
  const after = await call('GET', '/workspace', { sid });
  for (const key of ['tasks', 'milestones', 'requirements', 'files', 'changes']) assert.equal(after.json[key].some((r) => r.projectId === 'project-garden'), false, key);
  assert.equal((await call('DELETE', '/projects/project-garden', { sid })).status, 404);
});

test('tasks: create, read, update, filter, delete', async () => {
  const sid = await registered();
  assert.equal((await call('POST', '/tasks', { sid, body: { title: 'X', projectId: 'missing' } })).status, 404);
  assert.equal((await call('POST', '/tasks', { sid, body: { projectId: 'project-garden' } })).status, 400);
  assert.equal((await call('POST', '/tasks', { sid, body: { title: 'X', projectId: 'project-garden', due: '12/11' } })).status, 400);

  const created = await call('POST', '/tasks', { sid, body: { title: ' Write intro ', projectId: 'project-garden', due: '2026-11-20' } });
  assert.equal(created.status, 201);
  const id = created.json.task.id;
  assert.equal(created.json.task.title, 'Write intro');
  assert.equal(created.json.task.status, 'To do');

  assert.equal((await call('GET', `/tasks/${id}`, { sid })).json.task.due, '2026-11-20');
  const patched = await call('PATCH', `/tasks/${id}`, { sid, body: { status: 'Done', due: null, priority: 'high', notes: 'ok' } });
  assert.equal(patched.status, 200);
  assert.deepEqual([patched.json.task.status, patched.json.task.due, patched.json.task.priority], ['Done', null, 'high']);
  assert.equal((await call('PATCH', `/tasks/${id}`, { sid, body: { status: 'Finished' } })).status, 400);
  assert.equal((await call('PATCH', `/tasks/${id}`, { sid, body: { milestoneId: 'm5' } })).status, 400); // another project's milestone

  const done = await call('GET', '/tasks?projectId=project-garden&status=Done', { sid });
  assert.ok(done.json.tasks.some((t) => t.id === id));

  assert.equal((await call('DELETE', `/tasks/${id}`, { sid })).status, 204);
  assert.equal((await call('GET', `/tasks/${id}`, { sid })).status, 404);
  assert.equal((await call('DELETE', `/tasks/${id}`, { sid })).status, 404);
});

test('account: update, conflict, delete removes records', async () => {
  const sid = await registered();
  assert.equal((await call('PATCH', '/account', { sid, body: { name: 'Mira K.' } })).json.user.name, 'Mira K.');
  assert.equal((await call('PATCH', '/account', { sid, body: { email: 'nope' } })).status, 400);
  await call('POST', '/auth/logout', { sid });
  await call('POST', '/auth/register', { sid, body: registration({ email: 'other@example.com', name: 'Other' }) });
  const clash = await call('PATCH', '/account', { sid, body: { email: 'mira@example.com' } });
  assert.equal(clash.status, 409);

  assert.equal((await call('DELETE', '/account', { sid })).status, 204);
  assert.equal((await call('GET', '/auth/me', { sid })).status, 401);
  const relogin = await call('POST', '/auth/login', { sid, body: { email: 'other@example.com', password: PASSWORD } });
  assert.equal(relogin.status, 401);
});

test('session delete ends the sandbox', async () => {
  const sid = await newSession();
  assert.equal((await call('DELETE', '/sessions/current', { sid })).status, 204);
  assert.equal((await call('GET', '/auth/me', { sid })).status, 410);
});
