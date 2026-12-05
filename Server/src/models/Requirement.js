const mongoose = require('mongoose');
const config = require('../config');

const requirementSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    userId: { type: String, required: true },
    projectId: { type: String, required: true },
    title: { type: String, required: true },
    type: { type: String, default: 'functional' },
    status: { type: String, default: 'Draft' },
    verified: { type: Boolean, default: false },
    milestoneId: { type: String, default: null },
    description: { type: String, default: '' },
    acceptance: { type: mongoose.Schema.Types.Mixed, default: '' },
  },
  { versionKey: false, strict: false, autoIndex: config.NODE_ENV !== 'production' },
);

requirementSchema.index({ userId: 1, id: 1 }, { unique: true });
requirementSchema.index({ userId: 1, projectId: 1 });

module.exports = mongoose.model('Requirement', requirementSchema);
