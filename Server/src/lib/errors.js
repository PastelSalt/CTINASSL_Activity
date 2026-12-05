class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const notFound = (what = 'That item') => new ApiError(404, 'NOT_FOUND', `${what} was not found.`);

// Always answers with { error: { code, message, fields? } } and never leaks stack traces.
function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (res.headersSent) return next(err);
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' } });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'The request body is too large.' } });
  if (err.code === 11000 || err.cause?.code === 11000) {
    return res.status(409).json({ error: { code: 'CONFLICT', message: 'That record already exists.' } });
  }
  if (err.name === 'ValidationError' || err.name === 'CastError') {
    return res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: 'Invalid input.' } });
  }
  if (err.name === 'MongooseServerSelectionError' || err.name === 'MongoNetworkError' || err.name === 'MongoNotConnectedError') {
    return res.status(503).json({ error: { code: 'DB_UNAVAILABLE', message: 'Database is temporarily unavailable.' } });
  }
  console.error(err);
  return res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' } });
}

module.exports = { ApiError, notFound, errorHandler };
