import { useState } from 'react'
import { PageHeader } from '../components/layout'
import { StateGate } from '../components/states'
import { useWorkspace } from '../context'
import { navigate } from '../../../app/router'
import { useAuth, updateAccount, deleteAccount, resetDemo } from '../../../lib/auth'
import { clearWorkspace, showToast } from '../data/store'
import Modal from '../quickadd/Modal'

const DEFAULTS = { density: 'comfortable', motion: 'system', reminders: true }

/** Profile saves through the API and the account can be deleted. The preference fields below are still preview-only. */
function Profile() {
  const { user } = useAuth()
  const [form, setForm] = useState({ name: user?.name ?? '', email: user?.email ?? '' })
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const changed = form.name !== user?.name || form.email !== user?.email
  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }))
  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try { await updateAccount(form); showToast('Profile saved') } catch (e) { setError(e) } finally { setBusy(false) }
  }
  return (
    <form className="settings-card" aria-labelledby="acc-profile" onSubmit={save} noValidate>
      <h2 id="acc-profile">Profile</h2>
      <label className="field"><span>Name</span><input value={form.name} onChange={set('name')} autoComplete="name" aria-invalid={error?.fields?.name ? 'true' : undefined} />{error?.fields?.name && <small className="field-error" role="alert">{error.fields.name}</small>}</label>
      <label className="field"><span>Email</span><input type="email" value={form.email} onChange={set('email')} autoComplete="email" aria-invalid={error?.fields?.email ? 'true' : undefined} />{error?.fields?.email && <small className="field-error" role="alert">{error.fields.email}</small>}</label>
      {error && !error.fields?.name && !error.fields?.email && <p className="field-error" role="alert">{error.message}</p>}
      <button className="button button--small button--primary" type="submit" disabled={busy || !changed}>{busy ? 'Saving…' : 'Save profile'}</button>
    </form>
  )
}

function DataCard() {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const remove = async (event) => {
    event.preventDefault()
    try { await deleteAccount(); clearWorkspace(); navigate('/') } catch (e) { setError(e.message) }
  }
  const reset = async () => { await resetDemo(); clearWorkspace(); navigate('/login') }
  return (
    <section className="settings-card" aria-labelledby="acc-data"><h2 id="acc-data">Your data</h2>
      <p>This demo keeps everything in memory for the current browser session. Reloading the page, or resetting here, starts again with a clean slate.</p>
      <div className="chip-list">
        <button className="button button--small button--secondary" type="button" onClick={reset}>Reset demo</button>
        <button className="button button--small button--danger" type="button" aria-haspopup="dialog" onClick={() => setConfirming(true)}>Delete account</button>
      </div>
      <Modal open={confirming} onClose={() => setConfirming(false)} label="Delete account">
        <form onSubmit={remove}>
          <div className="ws-modal__head"><h2 className="ws-modal__title">Delete your account?</h2><p className="ws-modal__lede">Your profile, projects, tasks, and everything else in this workspace will be removed for good.</p></div>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="ws-modal__actions"><button className="button button--small button--secondary" type="button" onClick={() => setConfirming(false)}>Keep my account</button><button className="button button--small button--danger" type="submit">Delete account</button></div>
        </form>
      </Modal>
    </section>
  )
}

export default function AccountPage() {
  const { dev, setDev, shortcuts, setShortcuts, openShortcuts, weekStart, setWeekStart, theme, setTheme } = useWorkspace()
  const [form, setForm] = useState(DEFAULTS)
  const edited = JSON.stringify(form) !== JSON.stringify(DEFAULTS)
  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }))

  return (
    <>
      <PageHeader title="Account" description="Profile and preferences for your individual workspace." />
      <StateGate empty={{ title: 'Nothing to show' }}>
        <Profile />
        <p className="form-banner" role="note">Preferences below are a preview. Nothing is saved yet.{edited && <> <span className="badge badge--info badge--quiet">Edited</span> <button className="ws-link-button" type="button" onClick={() => setForm(DEFAULTS)}>Reset</button></>}</p>
        <section className="settings-card" aria-labelledby="acc-prefs"><h2 id="acc-prefs">Preferences</h2>
          <label className="field"><span>Week starts on</span><select value={weekStart} onChange={(e) => setWeekStart(e.target.value)}><option value="monday">Monday</option><option value="sunday">Sunday</option></select><small className="muted">Applies to the Calendar at once.</small></label>
          <label className="field"><span>Density</span><select value={form.density} onChange={set('density')}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
          <label className="field field--check"><input type="checkbox" checked={form.reminders} onChange={set('reminders')} /> <span>Remind me about tasks due today</span></label>
        </section>
        <section className="settings-card" aria-labelledby="acc-keys"><h2 id="acc-keys">Keyboard</h2>
          <label className="field field--check"><input type="checkbox" checked={shortcuts} onChange={(e) => setShortcuts(e.target.checked)} /> <span>Single-key shortcuts (Q for Quick add, ? for this list)</span></label>
          <p>Turn these off if you use speech input or press keys by accident. {`Ctrl+K and Ctrl+Z`} always work.</p>
          <button className="button button--small button--secondary" type="button" onClick={openShortcuts}>See all shortcuts</button>
        </section>
        <section className="settings-card" aria-labelledby="acc-look"><h2 id="acc-look">Appearance</h2>
          <label className="field"><span>Theme</span><select value={theme} onChange={(e) => setTheme(e.target.value)}><option value="system">Follow my device</option><option value="light">Light</option><option value="dark">Dark</option></select><small className="muted">Applies to the workspace at once. The landing and sign-in pages stay light.</small></label>
          <label className="field"><span>Motion</span><select value={form.motion} onChange={set('motion')}><option value="system">Follow my device</option><option value="reduced">Reduce motion</option></select></label>
        </section>
        <section className="settings-card" aria-labelledby="acc-privacy"><h2 id="acc-privacy">Privacy</h2>
          <p>This demo keeps what you enter in server memory for the current session only, and never writes it to disk. Don’t enter real personal data. Read the <a href="/privacy-policy">privacy policy</a> for how the real service will handle your data.</p>
        </section>
        <section className="settings-card" aria-labelledby="acc-dev"><h2 id="acc-dev">Developer</h2>
          <p>Tools for reviewing designed states. Most people never need these.</p>
          <label className="field field--check"><input type="checkbox" checked={dev} onChange={(e) => setDev(e.target.checked)} /> <span>Show developer tools bar</span></label>
        </section>
        <DataCard />
      </StateGate>
    </>
  )
}
