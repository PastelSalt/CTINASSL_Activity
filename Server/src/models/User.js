const mongoose = require('mongoose');
const config = require('../config');

const userSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    createdAt: { type: String, required: true },
    salt: { type: String, required: true, select: false },
    passwordHash: { type: String, required: true, select: false },
  },
  { versionKey: false, autoIndex: config.NODE_ENV !== 'production' },
);

module.exports = mongoose.model('User', userSchema);
