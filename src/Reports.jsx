import React, { useState } from 'react'
import { Phone } from 'lucide-react'
import { cents } from './OpsSettings'
import { money, stamp } from './ui'
import { LazyDetails } from './RequestParts'
import { RequestTicket } from './OpsRequests'
import { problems } from '../shared/service'
import { send } from './net'

function Report({ report: x, request: r, ...props }) {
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
      await props.refresh()
      setBusy(false)
    }
  }
  return (
    <article
      id={x.closedAt ? undefined : 'Reports-' + r.id}
      tabIndex={-1}
      className="panel stack"
      aria-label={'Report for ' + r.reference}
    >
      <div className="row">
        <div>
          <h3>{problems[x.kind]}</h3>
          <small>
            {r.reference} · {stamp(x.at)}
          </small>
        </div>
        <b className="requestStatus">{x.closedAt ? 'Closed' : 'Open'}</b>
      </div>
      <p className="reportText">{x.text}</p>
      <small>
        Customer: {r.customerName} · Rider: {r.riderName || 'None'}
      </small>
      {x.closedAt ? (
        <>
          <p>
            <b>Answer:</b> {x.answer}
          </p>
          <small>
            Closed {stamp(x.closedAt)}
            {x.refund > 0 && ' · Given back ' + money(x.refund)}
          </small>
          {x.notes && <p>Private notes: {x.notes}</p>}
        </>
      ) : (
        <>
          <a className="callLink" href={'tel:' + r.phone}>
            <Phone size={17} /> Call {r.customerName} · {r.phone}
          </a>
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
      <LazyDetails summary="Booking, receipt and chat">
        <RequestTicket request={r} {...props} />
      </LazyDetails>
    </article>
  )
}

export function Reports({ requests, ...props }) {
  const all = requests
    .flatMap((r) => (r.reports ?? []).map((report) => ({ report, request: r })))
    .sort((a, b) => b.report.at - a.report.at)
  const open = all.filter((x) => !x.report.closedAt)
  const closed = all.filter((x) => x.report.closedAt)
  const given = closed.reduce((sum, x) => sum + x.report.refund, 0)
  const cards = (list) => list.map((x) => <Report key={x.report.id} {...x} {...props} />)
  return (
    <>
      <section className="stack">
        <h2>
          Problem reports <small>({open.length})</small>
        </h2>
        {open.length ? cards(open) : <p className="panel">No open reports.</p>}
      </section>
      {closed.length > 0 && (
        <section className="stack">
          <h2>
            Closed reports <small>({closed.length})</small>
          </h2>
          <p>Money given back, all time: {money(given)}. It is not subtracted under Revenue.</p>
          {cards(closed)}
        </section>
      )}
    </>
  )
}
