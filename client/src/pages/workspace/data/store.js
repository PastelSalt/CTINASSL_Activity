import { useSyncExternalStore } from 'react'
import { api } from '../../../lib/api'

// Workspace data loaded from the server (PLAN-B-00 F4/F5). Selectors read `data()`, so every screen sees the same
// merged state. Task changes are applied at once and sent to the API; if the server refuses, the change is rolled
// back and a message says so. Nothing is persisted in the browser: a reload starts a new, empty session.

const EMPTY = { projects: [], milestones: [], tasks: [], requirements: [], files: [], changes: [] }

let state = EMPTY
let editedIds = new Set()   // tasks changed in this visit (drives "done this visit" counts)
let loaded = false
let history = []            // undo stack, at most HISTORY_LIMIT entries
let toast = null            // { key, message, canUndo } shown by components/Toast.jsx
let toastSeq = 0
const HISTORY_LIMIT = 20
let version = 0
let cache = null
const listeners = new Set()

const build = () => ({ ...state, tasks: state.tasks.map((task) => (editedIds.has(task.id) ? { ...task, edited: true } : task)) })

/** Current merged data. Selectors read from here. */
export const data = () => (cache ||= build())

const emit = () => {
  cache = null
  version += 1
  listeners.forEach((listener) => listener())
}

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Re-renders the caller whenever workspace data changes. */
export const useStoreVersion = () => useSyncExternalStore(subscribe, () => version)

export const isLoaded = () => loaded

/** Fetches the whole workspace for the logged-in user. */
export async function loadWorkspace() {
  const snapshot = await api.get('/workspace')
  state = { ...EMPTY, ...snapshot }
  editedIds = new Set()
  history = []
  toast = null
  loaded = true
  emit()
  emitToast()
}

/** Forgets everything loaded (logout, account deletion, reset). */
export function clearWorkspace() {
  state = EMPTY
  editedIds = new Set()
  history = []
  toast = null
  loaded = false
  emit()
  emitToast()
}

const replaceIn = (key, id, patch) => { state = { ...state, [key]: state[key].map((r) => (r.id === id ? { ...r, ...patch } : r)) } }

/* ---------- Toast ---------- */
const toastListeners = new Set()
const emitToast = () => toastListeners.forEach((listener) => listener())
export const subscribeToast = (listener) => { toastListeners.add(listener); return () => toastListeners.delete(listener) }
export const getToast = () => toast
export const dismissToast = () => { toast = null; emitToast() }
export const canUndo = () => history.length > 0
/** Plain message with no Undo (confirmations and errors). */
export const showToast = (message) => { toast = { key: ++toastSeq, message, canUndo: false }; emitToast() }
/** Changes made in this visit, newest first (for the Home list). */
export const getHistory = () => [...history].reverse()

const failure = (error) => showToast(`That didn’t save: ${error.message}`)

/* ---------- Tasks ---------- */

/** Creates a task on the server and adds it to the workspace. Resolves to the new id; rejects with the API error. */
export async function addTask(partial) {
  const { task } = await api.post('/tasks', partial)
  state = { ...state, tasks: [...state.tasks, task] }
  emit()
  return task.id
}

/** Applies `patch` to a task at once, records how to undo it, and saves it. `message` is shown in the toast. */
export function changeTask(id, patch, message) {
  const current = state.tasks.find((t) => t.id === id)
  if (!current) return
  const before = Object.fromEntries(Object.keys(patch).map((key) => [key, current[key]]))
  history = [...history.slice(-(HISTORY_LIMIT - 1)), { id, before, message }]
  editedIds = new Set(editedIds).add(id)
  replaceIn('tasks', id, patch)
  toast = { key: ++toastSeq, message, canUndo: true }
  emit()
  emitToast()
  api.patch(`/tasks/${id}`, patch).catch((error) => {
    replaceIn('tasks', id, before)
    history = history.filter((entry) => !(entry.id === id && entry.before === before))
    emit()
    failure(error)
  })
}

/** Reverts the most recent change. Returns the revert message, or null when there is nothing to undo. */
export function undoLast() {
  const entry = history[history.length - 1]
  if (!entry) return null
  history = history.slice(0, -1)
  if (state.tasks.some((t) => t.id === entry.id)) {
    replaceIn('tasks', entry.id, entry.before)
    api.patch(`/tasks/${entry.id}`, entry.before).catch(failure)
  }
  toast = { key: ++toastSeq, message: 'Change undone', canUndo: history.length > 0 }
  emit()
  emitToast()
  return 'Change undone'
}

/** Edits a task's text fields (title, notes). Saved first, then shown. */
export async function editTask(id, patch) {
  const { task } = await api.patch(`/tasks/${id}`, patch)
  replaceIn('tasks', id, task)
  emit()
  return task
}

export async function deleteTask(id) {
  await api.delete(`/tasks/${id}`)
  state = { ...state, tasks: state.tasks.filter((t) => t.id !== id) }
  history = history.filter((entry) => entry.id !== id)
  emit()
}

/* ---------- Projects ---------- */

/** Creates a project (with optional starter milestones and tasks). Resolves to the new project id. */
export async function addProject(project, milestones = [], tasks = []) {
  const created = await api.post('/projects', { ...project, milestones, tasks })
  state = {
    ...state,
    projects: [...state.projects, created.project],
    milestones: [...state.milestones, ...created.milestones],
    tasks: [...state.tasks, ...created.tasks],
  }
  emit()
  return created.project.id
}

export async function editProject(id, patch) {
  const { project } = await api.patch(`/projects/${id}`, patch)
  replaceIn('projects', id, project)
  emit()
  return project
}

/** Deletes a project; the server removes everything that belongs to it, and so does the local copy. */
export async function deleteProject(id) {
  await api.delete(`/projects/${id}`)
  const keep = (r) => r.projectId !== id
  state = {
    ...state,
    projects: state.projects.filter((p) => p.id !== id),
    milestones: state.milestones.filter(keep),
    tasks: state.tasks.filter(keep),
    requirements: state.requirements.filter(keep),
    files: state.files.filter(keep),
    changes: state.changes.filter(keep),
  }
  history = history.filter((entry) => state.tasks.some((t) => t.id === entry.id))
  emit()
}
