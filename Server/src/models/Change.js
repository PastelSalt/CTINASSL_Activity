const mongoose = require('mongoose');
const config = require('../config');

const changeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    userId: { type: String, required: true },
    projectId: { type: String, required: true },
    at: { type: String, default: '' },
    summary: { type: String, default: '' },
    recordType: { type: String, default: '' },
    recordId: { type: String, default: '' },
    reviewed: { type: Boolean, default: false },
    requirementIds: { type: [String], default: [] },
    taskIds: { type: [String], default: [] },
    fromVersion: { type: mongoose.Schema.Types.Mixed },
    toVersion: { type: mongoose.Schema.Types.Mixed },
    diff: { type: mongoose.Schema.Types.Mixed },
  },
  { versionKey: false, strict: false, autoIndex: config.NODE_ENV !== 'production' },
);

changeSchema.index({ userId: 1, id: 1 }, { unique: true });
changeSchema.index({ userId: 1, projectId: 1 });

module.exports = mongoose.model('Change', changeSchema);
