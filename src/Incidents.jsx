import React, { useState } from 'react'
import { stamp, money } from './ui'
import { PhotoField } from './RequestParts'
import { attention, mayHavePaid, minutesInStep } from '../shared/attention'

const failureText = {
  refused: 'Customer refused the order',
  'cannot-pay': 'Customer could not pay',
  'not-found': 'Customer could not be found',
  other: 'Other problem',
}

export const isSearch = (kind) => ['offline', 'passed', 'unclaimed'].includes(kind)

// Minutes since the problem started, not since the booking last moved.
export function waitedFor(r, kind, now) {
  const since = {
    report: r.reports?.find((x) => !x.closedAt)?.at,
    cancel: r.cancelAsk?.at,
    failed: r.failure?.at,
  }[kind]
  return since ? Math.max(0, Math.floor((now - since) / 60000)) : minutesInStep(r, now)
}

// Bookings that need the admin with their reasons, longest waiting first.
export function needsAction({ requests, riders, settings, serverTime: now }) {
  return requests
    .map((r) => [r, attention(r, { limits: settings.limits, riders, now })])
    .filter(([, reasons]) => reasons.length)
    .sort(([a, [x]], [b, [y]]) => waitedFor(b, y.kind, now) - waitedFor(a, x.kind, now))
}

export const notPaidText = (r) =>
  'I called ' + r.riderName + '. They have not paid for the food and will not buy it.'

export function CancelAsk({ request: r, admin, act, busy }) {
  const [declining, setDeclining] = useState(false)
  if (!r.cancelAsk) return null
  const maybePaid = mayHavePaid(r)
  return (
    <div className="warning stack">
      <p>
        <b>The customer asked to cancel:</b> {r.cancelAsk.reason}
      </p>
      <p>
        {!admin
          ? 'Do not buy yet. The admin will answer soon.' +
            (r.status === 'confirmed' ? ' If you already paid, record the purchase now.' : '')
          : maybePaid
            ? 'The customer agreed to a list, so ' +
              r.riderName +
              ' may already have paid. Call them first. If they paid, do not cancel: they record the purchase and deliver. If they cannot use their phone, record it for them below. If the customer refuses the food, the rider uses “Could not deliver”.'
            : 'Nothing is bought yet, so there is no charge. Call ' +
              r.riderName +
              ' before you approve.'}
      </p>
      {admin && !declining && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            act('cancel', {
              reason: 'Customer asked: ' + r.cancelAsk.reason.slice(0, 280),
              notPaid: maybePaid,
            })
          }}
        >
          {maybePaid && (
            <label className="ops-check">
              <input type="checkbox" required />
              {notPaidText(r)}
            </label>
          )}
          <div className="row">
            <button className="primary" disabled={busy}>
              Approve cancellation
            </button>
            {maybePaid && (
              <button
                type="button"
                className="soft"
                disabled={busy}
                onClick={() => act('decline-cancel', { reason: 'The rider already paid for the food.' })}
              >
                Rider already paid
              </button>
            )}
            <button type="button" className="soft" disabled={busy} onClick={() => setDeclining(true)}>
              Decline
            </button>
          </div>
        </form>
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
        <PhotoField
          label={'Photo of the food at the address' + (admin ? ' (optional)' : '')}
          required={!admin}
        />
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
      {failure.note && <p>{failure.note}</p>}
      {failure.photo && (
        <a
          className="callLink"
          href={'/api/requests/' + r.id + '/failure-photo'}
          target="_blank"
          rel="noreferrer"
        >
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

// The admin records the purchase or the delivery when the rider's phone does not work.
export function RecordForRider({ request: r, act, busy, fail, toJpeg }) {
  const buying = r.status === 'confirmed'
  const cents = (value) => Math.round(Number(value) * 100)
  async function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const reason = form.get('reason')
    if (!buying) return act('deliver', { cash: cents(form.get('cash')), reason })
    try {
      const file = form.get('photo')
      const photo = file.size ? await toJpeg(file) : undefined
      await act('purchase', {
        prices: form.getAll('price').map(cents),
        receipt: form.get('receipt'),
        photo,
        reason,
      })
    } catch (e) {
      fail(e.message)
    }
  }
  return (
    <details>
      <summary>
        Record the {buying ? 'purchase' : 'delivery'} for {r.riderName}
      </summary>
      <form className="stack" onSubmit={submit}>
        <p>
          Use this only when the rider cannot do it, for example when their phone is dead. Ask{' '}
          {r.riderName} for the exact amounts first. You cannot undo it.
        </p>
        {buying ? (
          <>
            {r.listAsk && (
              <p>The customer’s new change will not be used, because the food is already paid.</p>
            )}
            {r.agreed.items.map((item, i) => (
              <label key={i}>
                Paid for each {item.name} ({item.qty} ×, agreed up to {money(item.price)})
                <span className="peso">
                  <input
                    name="price"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={item.price / 100}
                    step="0.01"
                    required
                  />
                </span>
              </label>
            ))}
            <label>
              Receipt number
              <input name="receipt" required maxLength={150} placeholder="Or “no receipt”" />
            </label>
            <PhotoField label="Photo of the receipt (optional)" />
          </>
        ) : (
          <label>
            Cash from customer ({money(r.total)} to collect)
            <span className="peso">
              <input
                name="cash"
                type="number"
                inputMode="decimal"
                min={r.total / 100}
                step="0.01"
                required
              />
            </span>
          </label>
        )}
        <label>
          Why can the rider not record it?
          <input name="reason" required maxLength={300} />
        </label>
        <label className="ops-check">
          <input type="checkbox" required />
          {buying
            ? r.riderName + ' told me that they bought and paid for this food.'
            : r.riderName + ' told me that the customer has the food and paid.'}
        </label>
        <button className="soft" disabled={busy}>
          Save {buying ? 'purchase' : 'delivery'}
        </button>
      </form>
    </details>
  )
}

export function Reassign({ request: r, riders, act, busy }) {
  const bought = r.status === 'purchased'
  const maybePaid = !bought && mayHavePaid(r)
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
            notPaid: form.has('notPaid'),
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
        {maybePaid && (
          <>
            <p>
              If {r.riderName} already paid, do not move it yet. They record the purchase first, or you
              record it for them. Then the new rider pays them in cash and takes the food.
            </p>
            <label className="ops-check">
              <input type="checkbox" name="notPaid" required />
              {notPaidText(r)}
            </label>
          </>
        )}
        <button className="soft" disabled={busy}>
          Move booking
        </button>
      </form>
    </details>
  )
}
