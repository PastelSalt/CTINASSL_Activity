const mongoose = require('mongoose');
const config = require('../config');

const sessionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, default: null },
    createdAt: { type: Date, default: Date.now },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { versionKey: false, autoIndex: config.NODE_ENV !== 'production' },
);

sessionSchema.index({ lastSeenAt: 1 }, { expireAfterSeconds: config.SESSION_TTL_SECONDS });

module.exports = mongoose.model('Session', sessionSchema);
