import { useSyncExternalStore } from 'react'
import { api, forgetSession, setDemoSession } from './api'

// Who is logged in. `status` is 'loading' until `/api/auth/me` finishes on load, then 'ready'.
let state = { status: 'loading', user: null, error: null }
let bootstrapPromise = null
const listeners = new Set()
const set = (next) => { state = { ...state, ...next }; listeners.forEach((l) => l()) }
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l) }

/** Restores any active HttpOnly cookie session when the app loads. Safe to call more than once. */
export function bootstrapSession() {
  bootstrapPromise ||= api.get('/auth/me')
    .then(({ user }) => set({ status: 'ready', user, error: null }))
    .catch((error) => {
      if (error.status === 401) set({ status: 'ready', user: null, error: null })
      else set({ status: 'ready', user: null, error })
    })
    .finally(() => { bootstrapPromise = null })
  return bootstrapPromise
}

export const useAuth = () => useSyncExternalStore(subscribe, () => state)
export const getUser = () => state.user

const done = ({ user }) => { set({ status: 'ready', user, error: null }); return user }

export const register = (form) => {
  forgetSession()
  return api.post('/auth/register', form).then(done)
}

export const login = (form) => {
  forgetSession()
  return api.post('/auth/login', form).then(done)
}

export async function demoLogin() {
  forgetSession()
  const { sessionId, user } = await api.post('/auth/demo')
  setDemoSession(sessionId)
  return done({ user })
}

export async function logout() {
  try { await api.post('/auth/logout') } finally {
    forgetSession()
    set({ status: 'ready', user: null, error: null })
  }
}

export const updateAccount = (patch) => api.patch('/account', patch).then(done)

export async function deleteAccount() {
  await api.delete('/account')
  forgetSession()
  set({ status: 'ready', user: null, error: null })
}

/** Discards the active session (demo sandbox or current DB session). */
export async function resetDemo() {
  try { await api.delete('/sessions/current') } catch { /* already gone */ }
  forgetSession()
  set({ status: 'ready', user: null, error: null })
}
