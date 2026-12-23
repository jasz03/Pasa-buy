import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { Clock, Pause, Play } from 'lucide-react'
import { api, Modal } from './ui'
import { clock } from '../shared/service'

// Open, closed or paused, on every admin screen, and one button to change it.
export default function ServiceSwitch({ service, refresh }) {
  const { closed, ...saved } = service
  const [asking, ask] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const { paused, opens, closes } = saved
  const status = paused
    ? 'Paused'
    : closed
      ? 'Closed until ' + clock(opens)
      : opens
        ? 'Open until ' + clock(closes)
        : 'Open'
  const change = paused ? 'Open again' : 'Pause'
  async function submit(e) {
    e.preventDefault()
    const message = new FormData(e.currentTarget).get('message') ?? saved.message
    setBusy(true)
    fail('')
    try {
      await api('service', { ...saved, message, paused: !paused }, 'PUT')
      await refresh()
      ask(false)
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <span className="serviceStatus" data-open={!closed} role="status">
        <Clock size={17} /> {status}
      </span>
      <button className="serviceButton" onClick={() => ask(true)}>
        {paused ? <Play size={17} /> : <Pause size={17} />} {change}
      </button>
      {asking &&
        createPortal(
          <Modal title={paused ? 'Open again?' : 'Pause new requests?'} close={() => ask(false)}>
            <form className="stack" onSubmit={submit}>
              <p>
                {paused
                  ? 'Customers can send new requests again' +
                    (opens ? ' during your opening hours.' : '.')
                  : 'Customers cannot send new requests until you open again. Bookings in progress continue.'}
              </p>
              {!paused && (
                <label>
                  Message to customers (optional)
                  <input
                    name="message"
                    maxLength={200}
                    defaultValue={saved.message}
                    placeholder="Heavy rain. We will open again later."
                  />
                </label>
              )}
              {error && (
                <p role="alert" className="warning">
                  {error}
                </p>
              )}
              <button className="primary" disabled={busy}>
                {paused ? 'Accept new requests' : 'Pause new requests'}
              </button>
            </form>
          </Modal>,
          document.body
        )}
    </>
  )
}
