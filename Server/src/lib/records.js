// Helpers for reading and shaping a user's records inside a sandbox.
const COLLECTIONS = ['projects', 'milestones', 'tasks', 'requirements', 'files', 'changes'];

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.createdAt });
const publicRecord = ({ userId, ...rest }) => rest; // eslint-disable-line no-unused-vars

const mine = (sandbox, collection, userId) => sandbox[collection].filter((r) => r.userId === userId);
const findMine = (sandbox, collection, id, userId) => sandbox[collection].find((r) => r.id === id && r.userId === userId);

function removeUserRecords(sandbox, userId) {
  for (const key of COLLECTIONS) sandbox[key] = sandbox[key].filter((r) => r.userId !== userId);
}

module.exports = { COLLECTIONS, publicUser, publicRecord, mine, findMine, removeUserRecords };
