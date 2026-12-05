const mongoose = require('mongoose');
const config = require('../config');

const milestoneSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    userId: { type: String, required: true },
    projectId: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    start: { type: String, default: null },
    due: { type: String, default: null },
    phase: { type: Number, default: 0 },
    afterId: { type: String, default: null },
    order: { type: Number },
    done: { type: Boolean },
    blocked: { type: Boolean },
  },
  { versionKey: false, autoIndex: config.NODE_ENV !== 'production' },
);

milestoneSchema.index({ userId: 1, id: 1 }, { unique: true });
milestoneSchema.index({ userId: 1, projectId: 1 });

module.exports = mongoose.model('Milestone', milestoneSchema);
