import { lazy, useEffect, useState } from 'react'
import { navigate } from './router'
import { useAuth } from '../lib/auth'
import { isLoaded, loadWorkspace, useStoreVersion } from '../pages/workspace/data/store'

// The workspace needs a logged-in user and their data from the server (PLAN-B-00 F3/F4). Without a user, the
// visitor is sent to /login; the workspace code is only downloaded once there is one.
const WorkspaceApp = lazy(() => import('../pages/workspace/WorkspaceApp'))

export default function WorkspaceGate({ pathname }) {
  const { status, user } = useAuth()
  useStoreVersion() // re-render once the snapshot has loaded
  const ready = isLoaded()
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (status === 'ready' && !user) navigate('/login', { replace: true })
  }, [status, user])

  useEffect(() => {
    if (!user || isLoaded()) return undefined
    let cancelled = false
    loadWorkspace().catch((e) => { if (!cancelled) setError(e) })
    return () => { cancelled = true }
  }, [user, attempt])

  if (!user) return <div className="route-loading" aria-busy="true" />
  if (error && !ready) {
    return (
      <div className="route-loading" role="alert">
        <p>We couldn’t load your workspace. {error.message}</p>
        <button className="button button--small button--secondary" type="button" onClick={() => { setError(null); setAttempt((n) => n + 1) }}>Try again</button>
      </div>
    )
  }
  if (!ready) return <div className="route-loading" aria-busy="true" />
  return <WorkspaceApp pathname={pathname} />
}
