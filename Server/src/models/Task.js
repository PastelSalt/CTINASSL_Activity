const mongoose = require('mongoose');
const config = require('../config');

const subtaskSchema = new mongoose.Schema(
  {
    text: { type: String, required: true },
    done: { type: Boolean, default: false },
  },
  { _id: false },
);

const taskSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    userId: { type: String, required: true },
    projectId: { type: String, required: true },
    milestoneId: { type: String, default: null },
    title: { type: String, required: true, trim: true },
    notes: { type: String, default: '' },
    status: { type: String, default: 'To do' },
    priority: { type: String, default: 'normal' },
    due: { type: String, default: null },
    blocked: { type: Boolean, default: false },
    subtasks: { type: [subtaskSchema], default: [] },
    requirementIds: { type: [String], default: [] },
    fileIds: { type: [String], default: [] },
    changeIds: { type: [String], default: [] },
  },
  { versionKey: false, autoIndex: config.NODE_ENV !== 'production' },
);

taskSchema.index({ userId: 1, id: 1 }, { unique: true });
taskSchema.index({ userId: 1, projectId: 1, status: 1 });

module.exports = mongoose.model('Task', taskSchema);
