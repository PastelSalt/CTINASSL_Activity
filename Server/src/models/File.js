const mongoose = require('mongoose');
const config = require('../config');

const fileSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    userId: { type: String, required: true },
    projectId: { type: String, required: true },
    name: { type: String, required: true },
    kind: { type: String, default: '' },
    ext: { type: String, default: '' },
    bytes: { type: Number, default: 0 },
    tags: { type: [String], default: [] },
    updatedAt: { type: String, default: '' },
    description: { type: String, default: '' },
    requirementIds: { type: [String], default: [] },
    taskIds: { type: [String], default: [] },
    milestoneId: { type: String, default: null },
  },
  { versionKey: false, strict: false, autoIndex: config.NODE_ENV !== 'production' },
);

fileSchema.index({ userId: 1, id: 1 }, { unique: true });
fileSchema.index({ userId: 1, projectId: 1 });

module.exports = mongoose.model('File', fileSchema);
