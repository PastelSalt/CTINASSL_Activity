const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const { ApiError, errorHandler } = require('./lib/errors');
const { startSweeper } = require('./store/demoSandbox');

// Builds the Express app without listening, so tests can start it on a random port.
function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.TRUST_PROXY) app.set('trust proxy', config.TRUST_PROXY);

  app.use(helmet());
  if (config.CORS_ORIGIN) {
    const origins = config.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);
    app.use(cors({ origin: origins, credentials: true }));
  }

  app.use(cookieParser());
  app.use(express.json({ limit: config.BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: config.BODY_LIMIT }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.NODE_ENV === 'test' ? 1000 : 60,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res, next) => next(new ApiError(429, 'RATE_LIMITED', 'Too many attempts. Try again in a few minutes.')),
  });

  const api = express.Router();
  api.use('/auth/login', authLimiter);
  api.use('/auth/register', authLimiter);
  api.use(require('./routes/health'));
  api.use(require('./routes/sessions'));
  api.use(require('./routes/auth'));
  api.use(require('./routes/account'));
  api.use(require('./routes/workspace'));
  api.use(require('./routes/projects'));
  api.use(require('./routes/tasks'));
  api.use((req, res, next) => next(new ApiError(404, 'NOT_FOUND', 'No such API route.')));
  app.use('/api', api);

  app.use(errorHandler);
  startSweeper();
  return app;
}

module.exports = { createApp };
