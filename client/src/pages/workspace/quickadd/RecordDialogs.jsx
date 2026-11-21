import { useState } from 'react'
import Modal from './Modal'
import { PROJECT_STATUSES } from '../data/status'
import { deleteProject, deleteTask, editProject, editTask, showToast } from '../data/store'

// Edit and delete dialogs for tasks and projects (PLAN-B-00 F6). Each one saves through the API and reports
// a server refusal inside the dialog, next to the field it is about.

function useSave(onDone) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const run = async (action) => {
    setBusy(true)
    setError(null)
    try { await action(); onDone() } catch (e) { setError(e) } finally { setBusy(false) }
  }
  return { busy, error, run }
}

const FieldError = ({ id, error }) => (error ? <small className="field-error" id={id} role="alert">{error}</small> : null)

export function EditTaskDialog({ task, open, onClose }) {
  const [title, setTitle] = useState(task.title)
  const [notes, setNotes] = useState(task.notes || '')
  const { busy, error, run } = useSave(() => { showToast(`Saved: ${title.trim()}`); onClose() })
  const submit = (event) => { event.preventDefault(); run(() => editTask(task.id, { title, notes })) }
  return (
    <Modal open={open} onClose={onClose} label="Edit task">
      <form onSubmit={submit}>
        <div className="ws-modal__head"><h2 className="ws-modal__title">Edit task</h2></div>
        <label className="field"><span>Title</span><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoComplete="off" aria-invalid={error?.fields?.title ? 'true' : undefined} /><FieldError error={error?.fields?.title} /></label>
        <label className="field"><span>Notes</span><textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /><FieldError error={error?.fields?.notes} /></label>
        {error && !error.fields?.title && !error.fields?.notes && <p className="field-error" role="alert">{error.message}</p>}
        <div className="ws-modal__actions"><button className="button button--small button--secondary" type="button" onClick={onClose}>Cancel</button><button className="button button--small button--primary" type="submit" disabled={busy || !title.trim()}>{busy ? 'Saving…' : 'Save changes'}</button></div>
      </form>
    </Modal>
  )
}

export function EditProjectDialog({ project, open, onClose }) {
  const [form, setForm] = useState({ name: project.name, description: project.description || '', objective: project.objective || '', status: project.archived ? 'Archived' : project.status })
  const { busy, error, run } = useSave(() => { showToast(`Saved: ${form.name.trim()}`); onClose() })
  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }))
  const submit = (event) => { event.preventDefault(); run(() => editProject(project.id, form)) }
  const statuses = project.archived ? [...PROJECT_STATUSES, 'Archived'] : PROJECT_STATUSES
  return (
    <Modal open={open} onClose={onClose} label="Edit project">
      <form onSubmit={submit}>
        <div className="ws-modal__head"><h2 className="ws-modal__title">Edit project</h2></div>
        <label className="field"><span>Name</span><input autoFocus value={form.name} onChange={set('name')} maxLength={80} autoComplete="off" aria-invalid={error?.fields?.name ? 'true' : undefined} /><FieldError error={error?.fields?.name} /></label>
        <label className="field"><span>Description</span><textarea rows={3} value={form.description} onChange={set('description')} maxLength={600} /><FieldError error={error?.fields?.description} /></label>
        <label className="field"><span>Objective</span><textarea rows={3} value={form.objective} onChange={set('objective')} maxLength={600} /><FieldError error={error?.fields?.objective} /></label>
        <label className="field"><span>Status</span><select value={form.status} onChange={set('status')}>{statuses.map((s) => <option key={s}>{s}</option>)}</select><FieldError error={error?.fields?.status} /></label>
        {error && !Object.keys(error.fields || {}).length && <p className="field-error" role="alert">{error.message}</p>}
        <div className="ws-modal__actions"><button className="button button--small button--secondary" type="button" onClick={onClose}>Cancel</button><button className="button button--small button--primary" type="submit" disabled={busy || !form.name.trim()}>{busy ? 'Saving…' : 'Save changes'}</button></div>
      </form>
    </Modal>
  )
}

/** Confirmation that says exactly what will be removed. `onDeleted` runs after the server confirms. */
function ConfirmDelete({ open, onClose, title, children, confirmLabel, action, onDeleted }) {
  const { busy, error, run } = useSave(() => { onClose(); onDeleted?.() })
  return (
    <Modal open={open} onClose={onClose} label={title}>
      <form onSubmit={(event) => { event.preventDefault(); run(action) }}>
        <div className="ws-modal__head"><h2 className="ws-modal__title">{title}</h2><p className="ws-modal__lede">{children}</p></div>
        {error && <p className="field-error" role="alert">{error.message}</p>}
        <div className="ws-modal__actions"><button className="button button--small button--secondary" type="button" onClick={onClose}>Keep it</button><button className="button button--small button--danger" type="submit" disabled={busy}>{busy ? 'Deleting…' : confirmLabel}</button></div>
      </form>
    </Modal>
  )
}

export function DeleteTaskDialog({ task, open, onClose, onDeleted }) {
  return (
    <ConfirmDelete open={open} onClose={onClose} title="Delete this task?" confirmLabel="Delete task" action={() => deleteTask(task.id)} onDeleted={() => { showToast(`Deleted: ${task.title}`); onDeleted?.() }}>
      “{task.title}” will be removed for good. This can’t be undone.
    </ConfirmDelete>
  )
}

export function DeleteProjectDialog({ project, counts, open, onClose, onDeleted }) {
  return (
    <ConfirmDelete open={open} onClose={onClose} title="Delete this project?" confirmLabel="Delete project" action={() => deleteProject(project.id)} onDeleted={() => { showToast(`Deleted: ${project.name}`); onDeleted?.() }}>
      “{project.name}” and everything in it will be removed for good: {counts.tasks} task{counts.tasks === 1 ? '' : 's'}, {counts.requirements} requirement{counts.requirements === 1 ? '' : 's'}, {counts.files} file{counts.files === 1 ? '' : 's'}, and its history. This can’t be undone.
    </ConfirmDelete>
  )
}
