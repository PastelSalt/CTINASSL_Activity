const { Router } = require('express');
const config = require('../config');
const { ApiError, notFound } = require('../lib/errors');
const { newRecordId } = require('../lib/ids');
const { body, fail, taskInput } = require('../lib/validate');
const { mine, findMine, publicRecord } = require('../lib/records');
const { Project, Milestone, Task, File, Change } = require('../models');
const { resolveSession, requireUser } = require('../middleware/session');

const router = Router();
router.use('/tasks', resolveSession, requireUser);

router.get('/tasks', async (req, res) => {
  if (req.isDemo) {
    let tasks = mine(req.sandbox, 'tasks', req.user.id);
    if (typeof req.query.projectId === 'string') tasks = tasks.filter((t) => t.projectId === req.query.projectId);
    if (typeof req.query.status === 'string') tasks = tasks.filter((t) => t.status === req.query.status);
    return res.json({ tasks: tasks.map(publicRecord) });
  }

  const filter = { userId: req.user.id };
  if (typeof req.query.projectId === 'string') filter.projectId = req.query.projectId;
  if (typeof req.query.status === 'string') filter.status = req.query.status;
  const tasks = await Task.find(filter).lean();
  return res.json({ tasks: tasks.map(publicRecord) });
});

router.get('/tasks/:id', async (req, res) => {
  if (req.isDemo) {
    const task = findMine(req.sandbox, 'tasks', req.params.id, req.user.id);
    if (!task) throw notFound('That task');
    return res.json({ task: publicRecord(task) });
  }

  const task = await Task.findOne({ id: req.params.id, userId: req.user.id }).lean();
  if (!task) throw notFound('That task');
  return res.json({ task: publicRecord(task) });
});

/** A task can only point at its own project's milestones. */
function checkMilestoneSandbox(sandbox, userId, projectId, milestoneId) {
  if (milestoneId == null) return;
  const m = findMine(sandbox, 'milestones', milestoneId, userId);
  if (!m || m.projectId !== projectId) throw fail({ milestoneId: 'Choose a milestone from this project.' });
}

async function checkMilestoneDb(userId, projectId, milestoneId) {
  if (milestoneId == null) return;
  const m = await Milestone.findOne({ id: milestoneId, userId }).lean();
  if (!m || m.projectId !== projectId) throw fail({ milestoneId: 'Choose a milestone from this project.' });
}

router.post('/tasks', async (req, res) => {
  const { user } = req;
  const input = taskInput(body(req), false);

  const task = {
    id: newRecordId('t'),
    userId: user.id,
    milestoneId: null,
    notes: '',
    status: 'To do',
    priority: 'normal',
    due: null,
    blocked: false,
    subtasks: [],
    requirementIds: [],
    fileIds: [],
    changeIds: [],
    ...input,
  };

  if (req.isDemo) {
    const { sandbox } = req;
    if (!findMine(sandbox, 'projects', input.projectId, user.id)) throw notFound('That project');
    checkMilestoneSandbox(sandbox, user.id, input.projectId, input.milestoneId);
    if (mine(sandbox, 'tasks', user.id).length >= config.MAX_TASKS_PER_USER) {
      throw new ApiError(409, 'LIMIT_REACHED', 'You have reached the task limit for this demo.');
    }
    sandbox.tasks.push(task);
    return res.status(201).json({ task: publicRecord(task) });
  }

  const projectExists = await Project.exists({ id: input.projectId, userId: user.id });
  if (!projectExists) throw notFound('That project');
  await checkMilestoneDb(user.id, input.projectId, input.milestoneId);
  if ((await Task.countDocuments({ userId: user.id })) >= config.MAX_TASKS_PER_USER) {
    throw new ApiError(409, 'LIMIT_REACHED', 'You have reached the task limit.');
  }

  await Task.create(task);
  return res.status(201).json({ task: publicRecord(task) });
});

router.patch('/tasks/:id', async (req, res) => {
  const { user } = req;
  const input = taskInput(body(req), true);

  if (req.isDemo) {
    const { sandbox } = req;
    const task = findMine(sandbox, 'tasks', req.params.id, user.id);
    if (!task) throw notFound('That task');
    const projectId = input.projectId ?? task.projectId;
    if (input.projectId && !findMine(sandbox, 'projects', input.projectId, user.id)) throw notFound('That project');
    if ('milestoneId' in input || input.projectId) checkMilestoneSandbox(sandbox, user.id, projectId, 'milestoneId' in input ? input.milestoneId : task.milestoneId);
    Object.assign(task, input);
    return res.json({ task: publicRecord(task) });
  }

  const task = await Task.findOne({ id: req.params.id, userId: user.id }).lean();
  if (!task) throw notFound('That task');
  const projectId = input.projectId ?? task.projectId;
  if (input.projectId && !(await Project.exists({ id: input.projectId, userId: user.id }))) throw notFound('That project');
  if ('milestoneId' in input || input.projectId) {
    await checkMilestoneDb(user.id, projectId, 'milestoneId' in input ? input.milestoneId : task.milestoneId);
  }

  const updated = Object.keys(input).length
    ? await Task.findOneAndUpdate({ id: req.params.id, userId: user.id }, { $set: input }, { new: true }).lean()
    : task;
  return res.json({ task: publicRecord(updated) });
});

router.delete('/tasks/:id', async (req, res) => {
  const { user } = req;

  if (req.isDemo) {
    const { sandbox } = req;
    const task = findMine(sandbox, 'tasks', req.params.id, user.id);
    if (!task) throw notFound('That task');
    sandbox.tasks = sandbox.tasks.filter((t) => t !== task);
    for (const key of ['files', 'changes']) for (const r of sandbox[key]) if (r.userId === user.id && r.taskIds) r.taskIds = r.taskIds.filter((id) => id !== task.id);
    return res.status(204).end();
  }

  const deleted = await Task.findOneAndDelete({ id: req.params.id, userId: user.id }).lean();
  if (!deleted) throw notFound('That task');
  await Promise.all([
    File.updateMany({ userId: user.id, taskIds: deleted.id }, { $pull: { taskIds: deleted.id } }),
    Change.updateMany({ userId: user.id, taskIds: deleted.id }, { $pull: { taskIds: deleted.id } }),
  ]);
  return res.status(204).end();
});

module.exports = router;
