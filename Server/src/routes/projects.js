const { Router } = require('express');
const config = require('../config');
const { ApiError, notFound } = require('../lib/errors');
const { newRecordId } = require('../lib/ids');
const { body, fail, projectInput, validateMergedProject, dateOk, str } = require('../lib/validate');
const { mine, findMine, publicRecord, deleteProjectCascadeDb } = require('../lib/records');
const { Project, Milestone, Task } = require('../models');
const { resolveSession, requireUser } = require('../middleware/session');

const router = Router();
router.use('/projects', resolveSession, requireUser);

const todayIso = () => new Date().toISOString().slice(0, 10);
const addDaysFrom = (yyyyMmDd, days) => {
  const base = Date.parse(`${yyyyMmDd}T00:00:00Z`);
  return new Date(base + days * 86400000).toISOString().slice(0, 10);
};
const nowIso = () => new Date().toISOString();

router.get('/projects', async (req, res) => {
  if (req.isDemo) {
    return res.json({ projects: mine(req.sandbox, 'projects', req.user.id).map(publicRecord) });
  }
  const projects = await Project.find({ userId: req.user.id }).lean();
  return res.json({ projects: projects.map(publicRecord) });
});

router.get('/projects/:id', async (req, res) => {
  if (req.isDemo) {
    const project = findMine(req.sandbox, 'projects', req.params.id, req.user.id);
    if (!project) throw notFound('That project');
    return res.json({ project: publicRecord(project) });
  }
  const project = await Project.findOne({ id: req.params.id, userId: req.user.id }).lean();
  if (!project) throw notFound('That project');
  return res.json({ project: publicRecord(project) });
});

/** Starter milestones and tasks sent by the template picker. */
function starterItems(raw, key) {
  if (raw[key] === undefined) return [];
  const list = raw[key];
  const ok = Array.isArray(list) && list.length <= 20 && list.every((i) => i && typeof i === 'object' && typeof str(i.title) === 'string' && str(i.title).length >= 1 && str(i.title).length <= 200 && (i.due === undefined || i.due === null || dateOk(i.due)));
  if (!ok) throw fail({ [key]: 'Starter items need a title (up to 200 characters) and an optional YYYY-MM-DD date.' });
  return list.map((i) => ({ title: str(i.title), due: i.due ?? null }));
}

router.post('/projects', async (req, res) => {
  const { user } = req;
  const raw = body(req);
  const input = projectInput(raw, false);
  const milestones = starterItems(raw, 'milestones');
  const tasks = starterItems(raw, 'tasks');

  const today = todayIso();
  const start = input.start ?? today;
  const end = input.end ?? addDaysFrom(start, 90);
  const phases = input.phases ?? ['Plan'];
  const phaseIndex = input.phaseIndex ?? 0;
  validateMergedProject({ start, end, phases, phaseIndex }, input);

  const project = {
    id: newRecordId('p'),
    userId: user.id,
    category: 'Other',
    kind: 'blank',
    status: 'Planning',
    tone: 'pink',
    tags: [],
    description: '',
    objective: '',
    start,
    end,
    phases,
    phaseIndex,
    ...input,
    updatedAt: today,
    lastOpenedAt: nowIso(),
  };

  const milestoneDocs = milestones.map((m, order) => ({
    id: newRecordId('m'),
    userId: user.id,
    projectId: project.id,
    title: m.title,
    description: '',
    start: today,
    due: m.due,
    phase: 0,
    afterId: null,
    order,
  }));

  const taskDocs = tasks.map((t) => ({
    id: newRecordId('t'),
    userId: user.id,
    projectId: project.id,
    milestoneId: null,
    title: t.title,
    notes: '',
    status: 'To do',
    priority: 'normal',
    due: t.due,
    blocked: false,
    subtasks: [],
    requirementIds: [],
    fileIds: [],
    changeIds: [],
  }));

  if (req.isDemo) {
    const { sandbox } = req;
    if (mine(sandbox, 'projects', user.id).length >= config.MAX_PROJECTS_PER_USER) {
      throw new ApiError(409, 'LIMIT_REACHED', 'You have reached the project limit for this demo.');
    }
    if (mine(sandbox, 'tasks', user.id).length + tasks.length > config.MAX_TASKS_PER_USER) {
      throw new ApiError(409, 'LIMIT_REACHED', 'You have reached the task limit for this demo.');
    }
    sandbox.projects.push(project);
    sandbox.milestones.push(...milestoneDocs);
    sandbox.tasks.push(...taskDocs);
    return res.status(201).json({
      project: publicRecord(project),
      milestones: milestoneDocs.map(publicRecord),
      tasks: taskDocs.map(publicRecord),
    });
  }

  const [projectCount, taskCount] = await Promise.all([
    Project.countDocuments({ userId: user.id }),
    Task.countDocuments({ userId: user.id }),
  ]);
  if (projectCount >= config.MAX_PROJECTS_PER_USER) {
    throw new ApiError(409, 'LIMIT_REACHED', 'You have reached the project limit.');
  }
  if (taskCount + taskDocs.length > config.MAX_TASKS_PER_USER) {
    throw new ApiError(409, 'LIMIT_REACHED', 'You have reached the task limit.');
  }

  await Project.create(project);
  if (milestoneDocs.length) await Milestone.insertMany(milestoneDocs);
  if (taskDocs.length) await Task.insertMany(taskDocs);

  return res.status(201).json({
    project: publicRecord(project),
    milestones: milestoneDocs.map(publicRecord),
    tasks: taskDocs.map(publicRecord),
  });
});

router.patch('/projects/:id', async (req, res) => {
  const input = projectInput(body(req), true);

  if (req.isDemo) {
    const project = findMine(req.sandbox, 'projects', req.params.id, req.user.id);
    if (!project) throw notFound('That project');
    validateMergedProject(project, input);
    Object.assign(project, input, { updatedAt: todayIso() });
    return res.json({ project: publicRecord(project) });
  }

  const project = await Project.findOne({ id: req.params.id, userId: req.user.id }).lean();
  if (!project) throw notFound('That project');
  validateMergedProject(project, input);

  const updated = await Project.findOneAndUpdate(
    { id: req.params.id, userId: req.user.id },
    { $set: { ...input, updatedAt: todayIso() } },
    { new: true },
  ).lean();
  return res.json({ project: publicRecord(updated) });
});

// Deleting a project removes everything that belongs to it, so nothing is left orphaned.
router.delete('/projects/:id', async (req, res) => {
  if (req.isDemo) {
    const { sandbox, user } = req;
    const project = findMine(sandbox, 'projects', req.params.id, user.id);
    if (!project) throw notFound('That project');
    const owns = (r) => r.userId === user.id && r.projectId === project.id;
    const removedTasks = new Set(sandbox.tasks.filter(owns).map((t) => t.id));
    for (const key of ['milestones', 'tasks', 'requirements', 'files', 'changes']) sandbox[key] = sandbox[key].filter((r) => !owns(r));
    sandbox.projects = sandbox.projects.filter((p) => p !== project);
    for (const key of ['files', 'changes']) for (const r of sandbox[key]) if (r.userId === user.id && r.taskIds) r.taskIds = r.taskIds.filter((id) => !removedTasks.has(id));
    return res.status(204).end();
  }

  const deleted = await deleteProjectCascadeDb(req.user.id, req.params.id);
  if (!deleted) throw notFound('That project');
  return res.status(204).end();
});

module.exports = router;
