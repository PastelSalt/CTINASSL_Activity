const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const SESSION_TTL_SECONDS = Number(process.env.SESSION_TTL_SECONDS) || 2 * 60 * 60;

const config = {
  NODE_ENV,
  PORT: Number(process.env.PORT) || 8000,
  MONGODB_URI: process.env.MONGODB_URI || (NODE_ENV === 'production' ? '' : 'mongodb://127.0.0.1:27017/tsumugi'),
  MONGODB_TEST_URI: process.env.MONGODB_TEST_URI || 'mongodb://127.0.0.1:27017/tsumugi_test',
  BODY_LIMIT: '100kb',
  SESSION_TTL_SECONDS,
  SESSION_TTL_MS: SESSION_TTL_SECONDS * 1000,
  SWEEP_INTERVAL_MS: 5 * 60 * 1000,
  SESSION_COOKIE_NAME: 'tsumugi_sid',
  COOKIE_SAME_SITE: process.env.COOKIE_SAME_SITE || 'lax',
  COOKIE_SECURE: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : NODE_ENV === 'production',
  CORS_ORIGIN: process.env.CORS_ORIGIN || '',
  TRUST_PROXY: process.env.TRUST_PROXY === 'true' ? 1 : Number(process.env.TRUST_PROXY) || false,
  MAX_SESSIONS: 500,
  MAX_PROJECTS_PER_USER: 100,
  MAX_TASKS_PER_USER: 500,
  MAX_USERS_PER_SESSION: 10,
};

function validateConfig() {
  if (config.NODE_ENV === 'production' && !config.MONGODB_URI) {
    throw new Error('MONGODB_URI is required when NODE_ENV=production.');
  }
}

module.exports = { ...config, validateConfig };
