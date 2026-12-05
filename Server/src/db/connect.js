const mongoose = require('mongoose');
const config = require('../config');

/** Connects Mongoose to MongoDB with fail-fast timeout and env-appropriate autoIndex. */
async function connectDb(uri = config.MONGODB_URI) {
  if (!uri) throw new Error('MongoDB connection URI is missing.');
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    autoIndex: config.NODE_ENV !== 'production',
  });
  return mongoose.connection;
}

/** Disconnects Mongoose cleanly during shutdown or test teardown. */
async function disconnectDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

/** Returns true when Mongoose currently has an active MongoDB connection. */
const isDbReady = () => mongoose.connection.readyState === 1;

module.exports = { connectDb, disconnectDb, isDbReady };
