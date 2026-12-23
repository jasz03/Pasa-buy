import React, { useEffect, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { stamp, money } from './ui'
import { attention, attentionKinds, minutesInStep, waitText } from '../shared/attention'

const failureText = {
  refused: 'Customer refused the order',
  'cannot-pay': 'Customer could not pay',
  'not-found': 'Customer could not be found',
  other: 'Other problem',
}

const isSearch = (kind) => ['offline', 'passed', 'unclaimed'].includes(kind)

// Bookings with the same problem, longest waiting first.
function Problem({ kind, list, now, open }) {
  const [all, showAll] = useState(false)
  const [title, todo] = attentionKinds[kind]
  return (
    <section className="stack">
      <div>
        <h3>
          {title} <small>({list.length})</small>
        </h3>
        <p>{todo}</p>
      </div>
      <ul>
        {list.slice(0, all ? undefined : 3).map(([r, [first, ...others]]) => (
          <li key={r.id} className="row">
            <div className="place">
              <b>
                {r.store?.name ?? 'No store pinned'} · {r.area}
              </b>
              <small>
                {r.reference} · Waiting {waitText(minutesInStep(r, now))}
              </small>
              {first.detail && <span>{first.detail}</span>}
              {others
                .filter((x) => !(isSearch(kind) && isSearch(x.kind)))
                .map((x) => (
                  <small key={x.kind}>
                    Also: {attentionKinds[x.kind][0]}
                    {x.detail && ': ' + x.detail}
                  </small>
                ))}
            </div>
            <button
              className="soft"
              aria-label={'Open ' + r.reference}
              onClick={() => open(r.id, kind === 'report' ? 'Reports' : 'Requests')}
            >
              Open
            </button>
          </li>
        ))}
      </ul>
      {list.length > 3 && (
        <button className="link" aria-expanded={all} onClick={() => showAll(!all)}>
          {all ? 'Show fewer' : 'Show all ' + list.length}
        </button>
      )}
    </section>
  )
}

// Bookings that need the admin, shown on every tab and counted in the browser tab title.
export function Attention({ state, open }) {
  const { requests, riders, settings, serverTime: now } = state
  const waiting = requests
    .map((r) => [r, attention(r, { limits: settings.limits, riders, now })])
    .filter(([, reasons]) => reasons.length)
    .sort(([a], [b]) => minutesInStep(b, now) - minutesInStep(a, now))
  useEffect(() => {
    const title = document.title
    if (waiting.length) document.title = '(' + waiting.length + ') ' + title
    return () => {
      document.title = title
    }
  }, [waiting.length])
  if (!waiting.length) return null
  return (
    <section className="panel attention" aria-label="Bookings that need attention">
      <h2>
        <TriangleAlert size={20} /> Needs attention <small role="status">({waiting.length})</small>
      </h2>
      {Object.keys(attentionKinds).map((kind) => {
        const list = waiting.filter(([, reasons]) => reasons[0].kind === kind)
        return list.length > 0 && <Problem key={kind} {...{ kind, list, now, open }} />
      })}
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
      <summary>{admin ? 'Delivery failed' : 'Could not deliver'}</summary>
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
