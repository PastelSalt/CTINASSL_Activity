const { Router } = require('express');
const config = require('../config');
const { ApiError, notFound } = require('../lib/errors');
const { newRecordId } = require('../lib/ids');
const { body, fail, taskInput } = require('../lib/validate');
const { mine, findMine, publicRecord } = require('../lib/records');
const { session, requireUser } = require('../middleware/session');

const router = Router();
router.use('/tasks', session, requireUser);

router.get('/tasks', (req, res) => {
  let tasks = mine(req.sandbox, 'tasks', req.user.id);
  if (typeof req.query.projectId === 'string') tasks = tasks.filter((t) => t.projectId === req.query.projectId);
  if (typeof req.query.status === 'string') tasks = tasks.filter((t) => t.status === req.query.status);
  res.json({ tasks: tasks.map(publicRecord) });
});

router.get('/tasks/:id', (req, res) => {
  const task = findMine(req.sandbox, 'tasks', req.params.id, req.user.id);
  if (!task) throw notFound('That task');
  res.json({ task: publicRecord(task) });
});

/** A task can only point at its own project's milestones. */
function checkMilestone(sandbox, userId, projectId, milestoneId) {
  if (milestoneId == null) return;
  const m = findMine(sandbox, 'milestones', milestoneId, userId);
  if (!m || m.projectId !== projectId) throw fail({ milestoneId: 'Choose a milestone from this project.' });
}

router.post('/tasks', (req, res) => {
  const { sandbox, user } = req;
  const input = taskInput(body(req), false);
  if (!findMine(sandbox, 'projects', input.projectId, user.id)) throw notFound('That project');
  checkMilestone(sandbox, user.id, input.projectId, input.milestoneId);
  if (mine(sandbox, 'tasks', user.id).length >= config.MAX_TASKS_PER_USER) throw new ApiError(409, 'LIMIT_REACHED', 'You have reached the task limit for this demo.');

  const task = {
    id: newRecordId('t'), userId: user.id,
    milestoneId: null, notes: '', status: 'To do', priority: 'normal', due: null, blocked: false, subtasks: [], requirementIds: [], fileIds: [], changeIds: [],
    ...input,
  };
  sandbox.tasks.push(task);
  res.status(201).json({ task: publicRecord(task) });
});

router.patch('/tasks/:id', (req, res) => {
  const { sandbox, user } = req;
  const task = findMine(sandbox, 'tasks', req.params.id, user.id);
  if (!task) throw notFound('That task');
  const input = taskInput(body(req), true);
  const projectId = input.projectId ?? task.projectId;
  if (input.projectId && !findMine(sandbox, 'projects', input.projectId, user.id)) throw notFound('That project');
  if ('milestoneId' in input || input.projectId) checkMilestone(sandbox, user.id, projectId, 'milestoneId' in input ? input.milestoneId : task.milestoneId);
  Object.assign(task, input);
  res.json({ task: publicRecord(task) });
});

router.delete('/tasks/:id', (req, res) => {
  const { sandbox, user } = req;
  const task = findMine(sandbox, 'tasks', req.params.id, user.id);
  if (!task) throw notFound('That task');
  sandbox.tasks = sandbox.tasks.filter((t) => t !== task);
  for (const key of ['files', 'changes']) for (const r of sandbox[key]) if (r.userId === user.id && r.taskIds) r.taskIds = r.taskIds.filter((id) => id !== task.id);
  res.status(204).end();
});

module.exports = router;
