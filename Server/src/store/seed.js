const seed = require('./seed-data.json');

// Starter workspace for a new account. seed-data.json is a copy of client/src/pages/workspace/data/fixtures.js
// (without the workspace record), so the first screen is not empty. Each user gets their own deep copy.
function seedWorkspace(sandbox, userId) {
  const copy = JSON.parse(JSON.stringify(seed));
  for (const key of ['projects', 'milestones', 'tasks', 'requirements', 'files', 'changes']) {
    for (const record of copy[key]) sandbox[key].push({ ...record, userId });
  }
}

module.exports = { seedWorkspace };
