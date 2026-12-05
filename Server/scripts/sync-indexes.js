const config = require('../src/config');
const { connectDb, disconnectDb } = require('../src/db/connect');
const { ALL_MODELS } = require('../src/models');

async function syncIndexes() {
  config.validateConfig();
  await connectDb(config.MONGODB_URI);
  try {
    for (const Model of ALL_MODELS) {
      await Model.syncIndexes();
      console.log(`Synced indexes for ${Model.collection.name}`);
    }
  } finally {
    await disconnectDb();
  }
}

syncIndexes()
  .then(() => {
    console.log('All MongoDB indexes synced.');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Failed to sync MongoDB indexes:', error.message);
    process.exit(1);
  });
