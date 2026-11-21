const express = require('express');
const config = require('./config');
const { ApiError, errorHandler } = require('./lib/errors');
const { startSweeper } = require('./store/sessions');

// Builds the Express app without listening, so tests can start it on a random port.
function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: config.BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: config.BODY_LIMIT }));

  // Class-activity routes kept from the original server (PLAN-B-00 Q4); the hard-coded /login was removed.
  app.get('/', (req, res) => { res.send('Hello!'); });
  app.post('/greetings', (req, res) => {
    const { name, course, section } = req.body || {};
    res.status(200).json({ name, course, section, messages: `Hello, ${name} from ${course} section ${section}!` });
  });

  const api = express.Router();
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
