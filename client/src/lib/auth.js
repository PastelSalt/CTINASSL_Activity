import { useSyncExternalStore } from 'react'
import { api, ensureSession, forgetSession } from './api'

// Who is logged in, held in memory only. `status` is 'loading' until the first session exists, then 'ready'.
let state = { status: 'loading', user: null, error: null }
const listeners = new Set()
const set = (next) => { state = { ...state, ...next }; listeners.forEach((l) => l()) }
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l) }

/** Starts the session when the app loads. Safe to call more than once. */
export function bootstrapSession() {
  return ensureSession()
    .then(() => set({ status: 'ready', error: null }))
    .catch((error) => set({ status: 'ready', error }))
}

export const useAuth = () => useSyncExternalStore(subscribe, () => state)
export const getUser = () => state.user

const done = ({ user }) => { set({ user }); return user }

export const register = (form) => api.post('/auth/register', form).then(done)
export const login = (form) => api.post('/auth/login', form).then(done)
export const demoLogin = () => api.post('/auth/demo').then(done)

export async function logout() {
  try { await api.post('/auth/logout') } finally { set({ user: null }) }
}

export const updateAccount = (patch) => api.patch('/account', patch).then(done)

export async function deleteAccount() {
  await api.delete('/account')
  set({ user: null })
}

/** Discards the whole session on the server and starts a new empty one. */
export async function resetDemo() {
  try { await api.delete('/sessions/current') } catch { /* already gone */ }
  forgetSession()
  set({ user: null })
  await bootstrapSession()
}
