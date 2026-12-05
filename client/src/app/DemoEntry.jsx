import { useEffect, useState } from 'react'
import { navigate } from './router'
import { demoLogin } from '../lib/auth'

// "Explore the demo" links land here: log in as the seeded demo user, then open the workspace.
export default function DemoEntry() {
  const [error, setError] = useState(null)
  useEffect(() => {
    let cancelled = false
    demoLogin().then(() => { if (!cancelled) navigate('/home', { replace: true }) }).catch((e) => { if (!cancelled) setError(e) })
    return () => { cancelled = true }
  }, [])
  if (error) {
    return (
      <div className="route-loading" role="alert">
        <p>The demo couldn’t start. {error.message}</p>
        <a className="button button--small button--secondary" href="/login">Go to log in</a>
      </div>
    )
  }
  return <div className="route-loading" aria-busy="true" />
}
