const config = require('./src/config');
const { connectDb, disconnectDb } = require('./src/db/connect');
const { createApp } = require('./src/app');

async function start() {
  config.validateConfig();

  try {
    await connectDb(config.MONGODB_URI);
    console.log(`Connected to MongoDB (${config.MONGODB_URI})`);
  } catch (error) {
    console.error(`Failed to connect to MongoDB at ${config.MONGODB_URI}: ${error.message}`);
    console.error('Ensure your local MongoDB service is running (e.g. Start-Service MongoDB) and try again.');
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(config.PORT, (error) => {
    if (error) {
      console.error('Error starting the server:', error);
      process.exit(1);
    } else {
      console.log(`Server is running on http://localhost:${config.PORT}`);
    }
  });

  const shutdown = async (signal) => {
    console.log(`\nReceived ${signal}, shutting down...`);
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
