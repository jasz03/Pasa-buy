import React, { useEffect, useState } from 'react'
import { stamp, money } from './ui'
import { attention } from '../shared/attention'

const failureText = {
  refused: 'Customer refused the order',
  'cannot-pay': 'Customer could not pay',
  'not-found': 'Customer could not be found',
  other: 'Other problem',
}

// Bookings that need the admin, shown on every tab and counted in the browser tab title.
export function Attention({ state, open, openReports }) {
  const { requests, riders, settings, serverTime: now } = state
  const waiting = requests
    .map((r) => [r, attention(r, { limits: settings.limits, riders, now })])
    .filter(([, reasons]) => reasons.length)
  useEffect(() => {
    const title = document.title
    if (waiting.length) document.title = '(' + waiting.length + ') ' + title
    return () => {
      document.title = title
    }
  }, [waiting.length])
  if (!waiting.length) return null
  return (
    <section className="warning stack" role="status" aria-label="Bookings that need attention">
      <h2>
        Needs attention <small>({waiting.length})</small>
      </h2>
      {waiting.map(([r, reasons]) => (
        <p key={r.id}>
          <b>
            {r.reference} · {r.area}
          </b>{' '}
          {reasons.join(' ')}
        </p>
      ))}
      <button className="link" onClick={open}>
        Open requests
      </button>
      {requests.some((r) => r.reports?.some((x) => !x.closedAt)) && (
        <button className="link" onClick={openReports}>
          Open problem reports
        </button>
      )}
    </section>
  )
}

export function CancelAsk({ request: r, admin, act, busy }) {
  const [declining, setDeclining] = useState(false)
  if (!r.cancelAsk) return null
  return (
    <div className="warning stack">
      <p>
        <b>The customer asked to cancel:</b> {r.cancelAsk.reason}
      </p>
      {!admin && <p>Do not buy yet. The admin will answer soon.</p>}
      {admin && !declining && (
        <div className="row">
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              act('cancel', { reason: 'Customer asked: ' + r.cancelAsk.reason.slice(0, 280) })
            }
          >
            Approve cancellation
          </button>
          <button className="soft" disabled={busy} onClick={() => setDeclining(true)}>
            Decline
          </button>
        </div>
      )}
      {admin && declining && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            act('decline-cancel', { reason: new FormData(e.currentTarget).get('reason') })
          }}
        >
          <label>
            Reason for the customer
            <input name="reason" required maxLength={300} autoFocus />
          </label>
          <button className="soft" disabled={busy}>
            Send answer
          </button>
        </form>
      )}
    </div>
  )
}

export function FailForm({ admin, act, busy, fail, toJpeg }) {
  async function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    try {
      const file = form.get('photo')
      const photo = file.size ? await toJpeg(file) : undefined
      await act('fail', { reason: form.get('reason'), note: form.get('note'), photo })
    } catch (e) {
      fail(e.message)
    }
  }
  return (
    <details>
      <summary>Delivery failed</summary>
      <form className="stack" onSubmit={submit}>
        <p>
          Use this only when the customer will not take or pay for the order. It closes the booking. Keep
          the food for the admin.
        </p>
        <label>
          What happened?
          <select name="reason" required defaultValue="">
            <option value="" disabled>
              Choose a reason
            </option>
            {Object.entries(failureText).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label>
          Details for the admin
          <input name="note" required maxLength={300} />
        </label>
        <label>
          Photo of the food at the address {admin && '(optional)'}
          <input name="photo" type="file" accept="image/*" required={!admin} />
        </label>
        <button className="soft ops-danger" disabled={busy}>
          Close as failed
        </button>
      </form>
    </details>
  )
}

export function Failure({ request: r, admin, act, busy }) {
  const { failure } = r
  return (
    <div className="warning stack">
      <p>
        <b>{failureText[failure.reason]}</b> · {stamp(failure.at)}
      </p>
      <p>{failure.note}</p>
      {failure.photo && (
        <a href={'/api/requests/' + r.id + '/failure-photo'} target="_blank" rel="noreferrer">
          Open photo
        </a>
      )}
      {failure.settledAt ? (
        <p>
          PASA-BUY has the food and repays {r.riderName} {money(r.food)}.
        </p>
      ) : admin ? (
        <>
          <p>Confirm only after you have the food. The repayment then shows under Remittance.</p>
          <button className="primary" disabled={busy} onClick={() => act('settle')}>
            I have the food · Repay {money(r.food)}
          </button>
        </>
      ) : (
        <p>Bring the food to the admin. You are repaid {money(r.food)} after they confirm it.</p>
      )}
    </div>
  )
}

export function Reassign({ request: r, riders, act, busy }) {
  const bought = r.status === 'purchased'
  const others = riders.filter((x) => x.id !== r.riderId)
  return (
    <details>
      <summary>Change rider</summary>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          act('reassign', {
            riderId: form.get('rider') || undefined,
            reason: form.get('reason'),
            repaid: form.has('repaid'),
          })
        }}
      >
        <p>Call the new rider first. They get this booking at once.</p>
        <label>
          New rider
          <select name="rider" required={bought} defaultValue="">
            <option value="" disabled={bought}>
              {bought ? 'Choose a rider' : 'Any rider (open it again)'}
            </option>
            {others.map((x) => (
              <option key={x.id} value={x.id} disabled={!x.free}>
                {x.name + (x.free ? (x.online ? '' : ' (offline)') : ' (busy)')}
              </option>
            ))}
          </select>
        </label>
        <label>
          Reason
          <input name="reason" required maxLength={300} />
        </label>
        {bought && (
          <label className="ops-check">
            <input type="checkbox" name="repaid" required />
            The new rider has the food and paid {r.riderName} {money(r.food)} in cash
          </label>
        )}
        <button className="soft" disabled={busy}>
          Move booking
        </button>
      </form>
    </details>
  )
}
