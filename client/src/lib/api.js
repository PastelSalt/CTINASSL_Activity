// Thin fetch wrapper for the Tsumugi demo API (PLAN-B-00). The session id lives in this module only: it is never
// written to localStorage, a cookie, or the URL, so reloading the page starts a fresh, empty session.
const BASE = '/api'

let sessionId = null
let pending = null

export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields || {}
  }
}

async function send(method, path, body) {
  let response
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(sessionId ? { 'X-Session-Id': sessionId } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK', 'The server could not be reached. Check that it is running and try again.')
  }
  const text = await response.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* non-JSON body */ }
  if (!response.ok) {
    const error = json?.error
    throw new ApiError(response.status, error?.code || 'ERROR', error?.message || 'Something went wrong.', error?.fields)
  }
  return json
}

/** Creates the session once and returns its id. Concurrent callers share one request. */
export function ensureSession() {
  if (sessionId) return Promise.resolve(sessionId)
  pending ||= send('POST', '/sessions')
    .then((json) => { sessionId = json.sessionId; return sessionId })
    .finally(() => { pending = null })
  return pending
}

/** Forgets the session id (used after the server discarded it, or on reset). */
export const forgetSession = () => { sessionId = null }

async function request(method, path, body) {
  await ensureSession()
  try {
    return await send(method, path, body)
  } catch (error) {
    if (error.status === 410) forgetSession()
    throw error
  }
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body ?? {}),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
}
