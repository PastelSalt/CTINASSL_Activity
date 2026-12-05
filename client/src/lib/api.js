// Thin fetch wrapper for the Tsumugi API (PLAN-B-01).
// Real account sessions use HttpOnly cookies (`credentials: 'include'`) so login survives page refreshes.
// Public demo sessions hold an ephemeral `demoSessionId` in memory only (sent as `X-Session-Id`).
const BASE = '/api'

let demoSessionId = null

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
      credentials: 'include',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(demoSessionId ? { 'X-Session-Id': demoSessionId } : {}),
      },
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

export const setDemoSession = (id) => { demoSessionId = id || null }
export const forgetSession = () => { demoSessionId = null }

async function request(method, path, body) {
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
