import { useState } from 'react'
import { ArrowUpRight, MailCheck } from 'lucide-react'
import AuthShell from './AuthShell'
import { Checkbox, FormBanner, PasswordField, StatusPanel, TextField } from '../../components/forms/forms'
import { usePreviewState } from '../../hooks/usePreviewState'
import { navigate } from '../../app/router'
import { demoLogin, login, register } from '../../lib/auth'

const loginStates = [
  ['default', 'Default'],
  ['errors', 'Field errors'],
  ['invalid', 'Invalid credentials'],
  ['locked', 'Locked account'],
  ['unavailable', 'Service unavailable'],
]

const registerStates = [
  ['default', 'Default'],
  ['errors', 'Field errors'],
  ['exists', 'Email already used'],
  ['pending', 'Pending verification'],
  ['success', 'Success layout'],
]

const PASSWORD_HINT = 'Demo only — don’t enter a real password. It is kept in server memory for this browser session and then forgotten.'

const fieldsOf = (form, names) => Object.fromEntries(names.map((name) => [name, form.get(name)]))

function DemoActions({ onContinue }) {
  return <button className="button button--primary" type="button" onClick={onContinue}>Continue to demo workspace <ArrowUpRight size={16} strokeWidth={2.5} aria-hidden="true" /></button>
}

/** Runs an async auth call and keeps the busy flag and the server error for the form. */
function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const run = async (action) => {
    setBusy(true)
    setError(null)
    try { await action(); navigate('/home') } catch (e) { setError(e); setBusy(false) }
  }
  return { busy, error, run }
}

function LoginPage() {
  const state = usePreviewState(loginStates.map(([value]) => value))
  const { busy, error, run } = useSubmit()
  const showErrors = state === 'errors'
  const fe = error?.fields || {}
  const banners = {
    invalid: ['error', 'Email or password not recognized', 'Check them and try again, or reset your password.'],
    locked: ['error', 'This account is temporarily locked', 'Too many attempts were made. Try again later or reset your password.'],
    unavailable: ['error', 'Sign-in is unavailable right now', 'Please try again in a few minutes.'],
    errors: ['error', 'Check the highlighted fields', 'Two fields need attention before you can continue.'],
  }
  const serverBanner = !error ? null
    : error.code === 'INVALID_CREDENTIALS' ? banners.invalid
    : error.code === 'VALIDATION_FAILED' ? banners.errors
    : ['error', 'Sign-in is unavailable right now', error.message]
  const banner = serverBanner || banners[state]

  return (
    <AuthShell
      pageTitle="Log in"
      title="Welcome back to the thread."
      art="login"
      intro="Sign in to continue shaping the work that matters."
      previewStates={loginStates}
      currentState={state}
      note="Use a private device and keep your sign-in details secure."
    >
      {banner && <FormBanner tone={banner[0]} title={banner[1]} focus>{banner[2]}</FormBanner>}
      <form className="auth-form" noValidate onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); run(() => login(fieldsOf(form, ['email', 'password']))) }}>
        <TextField label="Email address" name="email" type="email" autoComplete="username" placeholder="you@example.com" error={fe.email || (showErrors ? 'Enter your email address.' : undefined)} />
        <PasswordField label="Password" name="password" autoComplete="current-password" hint={PASSWORD_HINT} error={fe.password || (showErrors ? 'Enter your password.' : undefined)} />
        <a className="auth-support-link" href="/forgot-password">Forgot password?</a>
        <div className="auth-actions">
          <span>New to Tsumugi? <a className="text-link" href="/register">Create account</a></span>
          <button className="button button--primary" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'} <ArrowUpRight size={16} strokeWidth={2.5} aria-hidden="true" /></button>
        </div>
        <button className="auth-demo-link" type="button" disabled={busy} onClick={() => run(demoLogin)}>Continue as demo user</button>
      </form>
    </AuthShell>
  )
}

function RegisterPage() {
  const state = usePreviewState(registerStates.map(([value]) => value))
  const { busy, error, run } = useSubmit()
  const showErrors = state === 'errors'
  const fe = error?.fields || {}

  if (state === 'pending' || state === 'success') {
    const pending = state === 'pending'
    return (
      <AuthShell pageTitle="Create account" title={pending ? 'Check your inbox.' : 'You’re in the thread.'} intro="This is a layout preview of the next step. No account was created." previewStates={registerStates} currentState={state} art="register">
        <StatusPanel
          icon={pending ? MailCheck : undefined}
          title={pending ? 'Confirm your email address' : 'Account created'}
          actions={<DemoActions onContinue={() => navigate('/home')} />}
        >
          {pending ? 'A verification link would be sent to your address. Nothing was sent in this demo.' : 'In the real flow this confirms the new account. In the demo, continue to the sample workspace.'}
        </StatusPanel>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      pageTitle="Create account"
      title="Start your next thread."
      intro="Create a home for the ideas, requirements, and deliverables you are bringing together."
      art="register"
      previewStates={registerStates}
      currentState={state}
      note="Your project thread starts with a clear place to begin."
    >
      {(showErrors || error?.code === 'VALIDATION_FAILED') && <FormBanner tone="error" title="Check the highlighted fields" focus>Some fields need attention before an account can be created.</FormBanner>}
      {(state === 'exists' || error?.code === 'EMAIL_TAKEN') && <FormBanner tone="error" title="That email is already in use" focus>Log in instead, or use a different address.</FormBanner>}
      {error && !['VALIDATION_FAILED', 'EMAIL_TAKEN'].includes(error.code) && <FormBanner tone="error" title="Account creation is unavailable right now" focus>{error.message}</FormBanner>}
      <form className="auth-form" noValidate onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        run(() => register({ ...fieldsOf(form, ['name', 'email', 'password', 'passwordConfirmation']), agreement: form.get('agreement') === 'on' }))
      }}>
        <TextField label="Display name" name="name" autoComplete="name" placeholder="Your name" error={fe.name || (showErrors ? 'Enter a display name.' : undefined)} />
        <TextField label="Email address" name="email" type="email" autoComplete="email" placeholder="you@example.com" error={fe.email || (showErrors ? 'Enter an email address like name@example.com.' : state === 'exists' ? 'This email already has an account.' : undefined)} />
        <PasswordField label="Password" name="password" autoComplete="new-password" hint={PASSWORD_HINT} showRequirements error={fe.password || (showErrors ? 'Choose a stronger password.' : undefined)} />
        <PasswordField label="Confirm password" name="passwordConfirmation" autoComplete="new-password" error={fe.passwordConfirmation || (showErrors ? 'The passwords do not match.' : undefined)} />
        <Checkbox name="agreement" error={fe.agreement || (showErrors ? 'Accept the Terms of Service to continue.' : undefined)}>
          I agree to the <a href="/terms-of-service">Terms of Service</a> and acknowledge the <a href="/privacy-policy">Privacy Policy</a> and <a href="/cookie-and-local-storage-policy">Cookie &amp; Local Storage Policy</a>.
        </Checkbox>
        <div className="auth-actions">
          <span>Already have an account? <a className="text-link" href="/login">Log in</a></span>
          <button className="button button--primary" type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'} <ArrowUpRight size={16} strokeWidth={2.5} aria-hidden="true" /></button>
        </div>
      </form>
    </AuthShell>
  )
}

export default function AuthPage({ mode }) {
  return mode === 'register' ? <RegisterPage /> : <LoginPage />
}
