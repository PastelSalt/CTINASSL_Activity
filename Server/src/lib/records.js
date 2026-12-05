const { COLLECTION_MODELS, Project, Milestone, Task, Requirement, File, Change } = require('../models');

// Helpers for reading, shaping, and cascading workspace records across MongoDB and the demo sandbox.
const COLLECTIONS = ['projects', 'milestones', 'tasks', 'requirements', 'files', 'changes'];

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.createdAt });

function publicRecord(doc) {
  if (!doc) return doc;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const { _id, __v, userId, ...rest } = plain; // eslint-disable-line no-unused-vars
  return rest;
}

const mine = (sandbox, collection, userId) => sandbox[collection].filter((r) => r.userId === userId);
const findMine = (sandbox, collection, id, userId) => sandbox[collection].find((r) => r.id === id && r.userId === userId);

function removeUserRecords(sandbox, userId) {
  for (const key of COLLECTIONS) sandbox[key] = sandbox[key].filter((r) => r.userId !== userId);
}

/** Deletes all workspace records owned by a user in MongoDB. */
async function removeUserRecordsDb(userId) {
  await Promise.all(Object.values(COLLECTION_MODELS).map((Model) => Model.deleteMany({ userId })));
}

/** Child-first non-transactional cascade delete for a project and its linked taskIds in MongoDB. */
async function deleteProjectCascadeDb(userId, projectId) {
  const project = await Project.findOne({ userId, id: projectId }).lean();
  if (!project) return false;

  const taskDocs = await Task.find({ userId, projectId }, { id: 1, _id: 0 }).lean();
  const removedTaskIds = taskDocs.map((t) => t.id);

  await Promise.all([
    Milestone.deleteMany({ userId, projectId }),
    Task.deleteMany({ userId, projectId }),
    Requirement.deleteMany({ userId, projectId }),
    File.deleteMany({ userId, projectId }),
    Change.deleteMany({ userId, projectId }),
  ]);

  if (removedTaskIds.length > 0) {
    await Promise.all([
      File.updateMany({ userId, taskIds: { $in: removedTaskIds } }, { $pull: { taskIds: { $in: removedTaskIds } } }),
      Change.updateMany({ userId, taskIds: { $in: removedTaskIds } }, { $pull: { taskIds: { $in: removedTaskIds } } }),
    ]);
  }

  await Project.deleteOne({ userId, id: projectId });
  return true;
}

module.exports = {
  COLLECTIONS,
  publicUser,
  publicRecord,
  mine,
  findMine,
  removeUserRecords,
  removeUserRecordsDb,
  deleteProjectCascadeDb,
};
