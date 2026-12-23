import React, { useState } from 'react'
import { cents } from './OpsSettings'
import { money, stamp } from './ui'
import { problems } from '../shared/service'
import { send } from './net'

// One problem report inside its booking.
export function Report({ report: x, request: r, refresh }) {
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [saved, setSaved] = useState(false)
  const given = r.reports.reduce((sum, y) => sum + y.refund, 0)
  async function act(action, body) {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      await send('reports/' + x.id + '/' + action, body)
      setSaved(action === 'notes')
    } catch (e) {
      fail(e.message)
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  return (
    <section className="report stack" data-open={!x.closedAt} aria-label="Problem report">
      <div className="row">
        <div>
          <h3>{problems[x.kind]}</h3>
          <small>Reported {stamp(x.at)}</small>
        </div>
        <b className="requestStatus">{x.closedAt ? 'Closed' : 'Open'}</b>
      </div>
      {x.text && <p className="reportText">{x.text}</p>}
      {x.closedAt ? (
        <>
          {x.answer && (
            <p>
              <b>Answer:</b> {x.answer}
            </p>
          )}
          <small>
            Closed {stamp(x.closedAt)}
            {x.refund > 0 && ' · Given back ' + money(x.refund)}
          </small>
          {x.notes && <p>Private notes: {x.notes}</p>}
        </>
      ) : (
        <>
          <p>Call {r.customerName} first, then send an answer.</p>
          <form
            className="stack"
            onChange={() => setSaved(false)}
            onSubmit={(e) => {
              e.preventDefault()
              act('notes', { notes: new FormData(e.currentTarget).get('notes') })
            }}
          >
            <label>
              Private notes
              <textarea name="notes" rows="2" maxLength={2000} defaultValue={x.notes} />
            </label>
            <button className="soft" disabled={busy}>
              Save notes
            </button>
            {saved && <small role="status">Notes saved.</small>}
          </form>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              act('close', { answer: form.get('answer'), refund: cents(form.get('refund') || 0) })
            }}
          >
            <label>
              Answer to the customer
              <textarea name="answer" rows="2" required maxLength={1000} />
            </label>
            {r.status === 'completed' && (
              <label>
                Money given back (₱, optional)
                <input
                  name="refund"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max={(r.total - given) / 100}
                  step="0.01"
                />
                <small>
                  Record only: pay the customer yourself. Rider earnings and remittance do not change.
                </small>
              </label>
            )}
            <button className="primary" disabled={busy}>
              Send answer and close
            </button>
          </form>
        </>
      )}
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </section>
  )
}
