import React, { useEffect, useState } from 'react'
import { api, stamp } from './ui'

// Backup and server problems, on every admin screen. `times` adds when the last backups were made.
export default function SystemStatus({ times }) {
  const [system, setSystem] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const load = () =>
      api('system').then(
        (next) => {
          setSystem(next)
          setFailed(false)
        },
        () => setFailed(true)
      )
    load()
    const timer = setInterval(load, 300000)
    return () => clearInterval(timer)
  }, [])
  if (failed) return <p className="warning">Backup status could not be loaded.</p>
  if (!system) return null
  const { backup, errors } = system
  return (
    <>
      {backup?.problem && (
        <p className="warning" role="alert">
          <b>Backup problem.</b> {backup.problem}
        </p>
      )}
      {errors.length > 0 && (
        <details className="warning">
          <summary>Server errors in the last 24 hours ({errors.length})</summary>
          {errors.map((e, i) => (
            <p key={i}>
              {stamp(e.at)} · {e.route} · {e.message}
            </p>
          ))}
        </details>
      )}
      {times && backup && (
        <small>
          Last backup: {backup.at ? stamp(backup.at) : 'none yet'} · Second copy:{' '}
          {backup.copyAt ? stamp(backup.copyAt) : 'none yet'}
        </small>
      )}
    </>
  )
}
