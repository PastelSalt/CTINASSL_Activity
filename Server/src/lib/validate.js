const { ApiError } = require('./errors');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const PROJECT_STATUSES = ['Planning', 'Active', 'On hold', 'Done', 'Archived'];
const PROJECT_KINDS = ['software', 'creative', 'research', 'multimedia', 'blank'];
const TONES = ['pink', 'blue', 'lilac', 'yellow', 'green'];
const TASK_STATUSES = ['To do', 'Doing', 'Done'];
const PRIORITIES = ['normal', 'high'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v.trim() : v);

/** Mirrors passwordRules in client/src/components/forms/forms.jsx. */
const passwordProblem = (p) => {
  if (typeof p !== 'string' || p.length < 12) return 'Use at least 12 characters.';
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p)) return 'Use both upper and lower case letters.';
  if (!/[\d\W_]/.test(p)) return 'Include a number or a symbol.';
  return null;
};

const dateOk = (v) => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v));

function fail(fields) {
  return new ApiError(400, 'VALIDATION_FAILED', 'Check the highlighted fields.', fields);
}

function body(req) {
  return isObject(req.body) ? req.body : {};
}

function validateName(v, label = 'name') {
  const s = str(v);
  if (typeof s !== 'string' || s.length < 1) return `Enter a ${label}.`;
  if (s.length > 80) return `Keep the ${label} under 80 characters.`;
  return null;
}

function validateEmail(v) {
  const s = str(v);
  if (typeof s !== 'string' || !EMAIL.test(s) || s.length > 254) return 'Enter an email address like name@example.com.';
  return null;
}

const normalizeEmail = (v) => String(v).trim().toLowerCase();

/** Fields a client may set on a project. `partial` skips required checks (PATCH). */
function projectInput(raw, partial) {
  const errors = {};
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(raw, k);

  if (has('name') || !partial) {
    const s = str(raw.name);
    if (typeof s !== 'string' || s.length < 1 || s.length > 80) errors.name = 'Enter a project name (up to 80 characters).';
    else out.name = s;
  }
  const textFields = { description: 600, objective: 600, category: 40 };
  for (const [k, max] of Object.entries(textFields)) {
    if (has(k)) {
      const s = str(raw[k]);
      if (typeof s !== 'string' || s.length > max) errors[k] = `Keep this under ${max} characters.`;
      else out[k] = s;
    }
  }
  if (has('status')) PROJECT_STATUSES.includes(raw.status) ? (out.status = raw.status) : (errors.status = 'Choose a valid status.');
  if (has('kind')) PROJECT_KINDS.includes(raw.kind) ? (out.kind = raw.kind) : (errors.kind = 'Choose a valid kind.');
  if (has('tone')) TONES.includes(raw.tone) ? (out.tone = raw.tone) : (errors.tone = 'Choose a valid colour.');
  for (const k of ['start', 'end']) {
    if (has(k)) dateOk(raw[k]) ? (out[k] = raw[k]) : (errors[k] = 'Use the format YYYY-MM-DD.');
  }
  if (has('tags')) {
    if (Array.isArray(raw.tags) && raw.tags.length <= 20 && raw.tags.every((t) => typeof t === 'string' && t.length <= 30)) out.tags = raw.tags.map((t) => t.trim()).filter(Boolean);
    else errors.tags = 'Tags must be a list of short words.';
  }
  if (has('phases')) {
    if (Array.isArray(raw.phases) && raw.phases.length >= 1 && raw.phases.length <= 12 && raw.phases.every((t) => typeof t === 'string' && t.length <= 40)) out.phases = raw.phases;
    else errors.phases = 'Phases must be a short list of names.';
  }
  if (has('phaseIndex')) Number.isInteger(raw.phaseIndex) && raw.phaseIndex >= 0 ? (out.phaseIndex = raw.phaseIndex) : (errors.phaseIndex = 'Use a whole number.');
  if (out.start && out.end && out.end < out.start) errors.end = 'The end date cannot be before the start date.';
  if (Object.keys(errors).length) throw fail(errors);
  return out;
}

/** Validates merged project fields (used on PATCH/create so partial updates cannot break invariants). */
function validateMergedProject(existing, patch) {
  const errors = {};
  const start = patch.start ?? existing.start;
  const end = patch.end ?? existing.end;
  const phases = patch.phases ?? existing.phases ?? ['Plan'];
  const phaseIndex = patch.phaseIndex ?? existing.phaseIndex ?? 0;
  if (start && end && end < start) errors.end = 'The end date cannot be before the start date.';
  if (phaseIndex >= phases.length) errors.phaseIndex = 'Choose a valid phase.';
  if (Object.keys(errors).length) throw fail(errors);
}

const subtasksOk = (v) => Array.isArray(v) && v.length <= 50 && v.every((s) => isObject(s) && typeof s.text === 'string' && s.text.length <= 200 && typeof s.done === 'boolean');

/** Fields a client may set on a task. `projectId` existence is checked by the route. */
function taskInput(raw, partial) {
  const errors = {};
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(raw, k);

  if (has('title') || !partial) {
    const s = str(raw.title);
    if (typeof s !== 'string' || s.length < 1 || s.length > 200) errors.title = 'Enter a task title (up to 200 characters).';
    else out.title = s;
  }
  if (has('notes')) {
    if (typeof raw.notes === 'string' && raw.notes.length <= 2000) out.notes = raw.notes;
    else errors.notes = 'Keep notes under 2000 characters.';
  }
  if (has('status')) TASK_STATUSES.includes(raw.status) ? (out.status = raw.status) : (errors.status = 'Choose To do, Doing, or Done.');
  if (has('priority')) PRIORITIES.includes(raw.priority) ? (out.priority = raw.priority) : (errors.priority = 'Choose normal or high.');
  if (has('due')) raw.due === null || dateOk(raw.due) ? (out.due = raw.due) : (errors.due = 'Use the format YYYY-MM-DD, or no date.');
  if (has('blocked')) typeof raw.blocked === 'boolean' ? (out.blocked = raw.blocked) : (errors.blocked = 'Use true or false.');
  if (has('subtasks')) subtasksOk(raw.subtasks) ? (out.subtasks = raw.subtasks.map((s) => ({ text: s.text.trim(), done: s.done }))) : (errors.subtasks = 'Subtasks must be a list of { text, done }.');
  if (has('projectId')) typeof raw.projectId === 'string' ? (out.projectId = raw.projectId) : (errors.projectId = 'Choose a project.');
  if (has('milestoneId')) raw.milestoneId === null || typeof raw.milestoneId === 'string' ? (out.milestoneId = raw.milestoneId) : (errors.milestoneId = 'Invalid milestone.');
  if (!partial && !has('projectId')) errors.projectId = 'Choose a project.';
  if (Object.keys(errors).length) throw fail(errors);
  return out;
}

module.exports = { body, fail, passwordProblem, validateName, validateEmail, normalizeEmail, projectInput, validateMergedProject, taskInput, isObject, dateOk, str };
