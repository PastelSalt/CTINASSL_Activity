const { Router } = require('express');
const config = require('../config');
const { ApiError, notFound } = require('../lib/errors');
const { newRecordId } = require('../lib/ids');
const { body, fail, projectInput, dateOk, str } = require('../lib/validate');
const { mine, findMine, publicRecord } = require('../lib/records');
const { session, requireUser } = require('../middleware/session');

const router = Router();
router.use('/projects', session, requireUser);

const DEMO_DAY = '2026-11-12'; // the client's fixed demo date (data/format.js)

router.get('/projects', (req, res) => {
  res.json({ projects: mine(req.sandbox, 'projects', req.user.id).map(publicRecord) });
});

router.get('/projects/:id', (req, res) => {
  const project = findMine(req.sandbox, 'projects', req.params.id, req.user.id);
  if (!project) throw notFound('That project');
  res.json({ project: publicRecord(project) });
});

/** Starter milestones and tasks sent by the template picker. */
function starterItems(raw, key) {
  if (raw[key] === undefined) return [];
  const list = raw[key];
  const ok = Array.isArray(list) && list.length <= 20 && list.every((i) => i && typeof i === 'object' && typeof str(i.title) === 'string' && str(i.title).length >= 1 && str(i.title).length <= 200 && (i.due === undefined || i.due === null || dateOk(i.due)));
  if (!ok) throw fail({ [key]: 'Starter items need a title (up to 200 characters) and an optional YYYY-MM-DD date.' });
  return list.map((i) => ({ title: str(i.title), due: i.due ?? null }));
}

router.post('/projects', (req, res) => {
  const { sandbox, user } = req;
  const raw = body(req);
  const input = projectInput(raw, false);
  const milestones = starterItems(raw, 'milestones');
  const tasks = starterItems(raw, 'tasks');

  if (mine(sandbox, 'projects', user.id).length >= config.MAX_PROJECTS_PER_USER) throw new ApiError(409, 'LIMIT_REACHED', 'You have reached the project limit for this demo.');
  if (mine(sandbox, 'tasks', user.id).length + tasks.length > config.MAX_TASKS_PER_USER) throw new ApiError(409, 'LIMIT_REACHED', 'You have reached the task limit for this demo.');

  const project = {
    id: newRecordId('p'), userId: user.id,
    category: 'Other', kind: 'blank', status: 'Planning', tone: 'pink', tags: [], description: '', objective: '',
    start: DEMO_DAY, end: '2027-02-12', phases: ['Plan'], phaseIndex: 0,
    ...input,
    updatedAt: DEMO_DAY, lastOpenedAt: `${DEMO_DAY}T12:00:00`,
  };
  sandbox.projects.push(project);
  milestones.forEach((m, order) => sandbox.milestones.push({ id: newRecordId('m'), userId: user.id, projectId: project.id, title: m.title, description: '', start: DEMO_DAY, due: m.due, phase: 0, afterId: null, order }));
  tasks.forEach((t) => sandbox.tasks.push({ id: newRecordId('t'), userId: user.id, projectId: project.id, milestoneId: null, title: t.title, notes: '', status: 'To do', priority: 'normal', due: t.due, blocked: false, subtasks: [], requirementIds: [], fileIds: [], changeIds: [] }));

  res.status(201).json({
    project: publicRecord(project),
    milestones: sandbox.milestones.filter((m) => m.projectId === project.id && m.userId === user.id).map(publicRecord),
    tasks: sandbox.tasks.filter((t) => t.projectId === project.id && t.userId === user.id).map(publicRecord),
  });
});

router.patch('/projects/:id', (req, res) => {
  const project = findMine(req.sandbox, 'projects', req.params.id, req.user.id);
  if (!project) throw notFound('That project');
  Object.assign(project, projectInput(body(req), true), { updatedAt: DEMO_DAY });
  res.json({ project: publicRecord(project) });
});

// Deleting a project removes everything that belongs to it, so nothing is left orphaned.
router.delete('/projects/:id', (req, res) => {
  const { sandbox, user } = req;
  const project = findMine(sandbox, 'projects', req.params.id, user.id);
  if (!project) throw notFound('That project');
  const owns = (r) => r.userId === user.id && r.projectId === project.id;
  const removedTasks = new Set(sandbox.tasks.filter(owns).map((t) => t.id));
  for (const key of ['milestones', 'tasks', 'requirements', 'files', 'changes']) sandbox[key] = sandbox[key].filter((r) => !owns(r));
  sandbox.projects = sandbox.projects.filter((p) => p !== project);
  // Other projects never reference these tasks, but keep link arrays tidy anyway.
  for (const key of ['files', 'changes']) for (const r of sandbox[key]) if (r.userId === user.id && r.taskIds) r.taskIds = r.taskIds.filter((id) => !removedTasks.has(id));
  res.status(204).end();
});

module.exports = router;
