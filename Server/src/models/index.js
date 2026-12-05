const User = require('./User');
const Session = require('./Session');
const Project = require('./Project');
const Milestone = require('./Milestone');
const Task = require('./Task');
const Requirement = require('./Requirement');
const File = require('./File');
const Change = require('./Change');

const COLLECTION_MODELS = {
  projects: Project,
  milestones: Milestone,
  tasks: Task,
  requirements: Requirement,
  files: File,
  changes: Change,
};

const ALL_MODELS = [User, Session, Project, Milestone, Task, Requirement, File, Change];

module.exports = {
  User,
  Session,
  Project,
  Milestone,
  Task,
  Requirement,
  File,
  Change,
  COLLECTION_MODELS,
  ALL_MODELS,
};
