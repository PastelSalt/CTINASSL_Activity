const mongoose = require('mongoose');
const config = require('../config');

const projectSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    userId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, default: 'Other' },
    kind: { type: String, default: 'blank' },
    status: { type: String, default: 'Planning' },
    tone: { type: String, default: 'pink' },
    tags: { type: [String], default: [] },
    description: { type: String, default: '' },
    objective: { type: String, default: '' },
    start: { type: String, required: true },
    end: { type: String, required: true },
    phases: { type: [String], default: ['Plan'] },
    phaseIndex: { type: Number, default: 0 },
    updatedAt: { type: String, required: true },
    lastOpenedAt: { type: String, required: true },
    archived: { type: Boolean },
    archivedAt: { type: String },
  },
  { versionKey: false, autoIndex: config.NODE_ENV !== 'production' },
);

projectSchema.index({ userId: 1, id: 1 }, { unique: true });
projectSchema.index({ userId: 1 });

module.exports = mongoose.model('Project', projectSchema);
