import React, { useEffect, useState } from 'react'
import { api, money, Skeleton, stamp } from './ui'
import { send } from './net'
import { closed } from './OpsRequests'
import { balance as remitBalance } from '../shared/earnings'

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0)

export function RiderAccount({ id, name, bookings, remittances, onRemit }) {
  const { pending, waiting, carried, due: balance } = remitBalance(bookings, remittances)
  const [skipped, skip] = useState([]),
    [received, setReceived] = useState(''),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, fail] = useState('')
  const chosen = pending.filter((b) => !skipped.includes(b.id))
  const due = sum(chosen, 'due')
  // Below zero after failed deliveries: the admin pays the rider instead.
  const paying = due + carried < 0
  const cash = Math.round(Number(received) * 100)
  const differs = received !== '' && (paying ? -cash : cash) !== due
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    fail('')
    try {
      await onRemit({
        requestIds: chosen.map((b) => b.id),
        received: paying ? 0 : cash,
        paid: paying ? cash : 0,
        note,
      })
      setReceived('')
      setNote('')
      skip([])
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section id={id} tabIndex={-1} className="panel stack" aria-label={'Remittance for ' + name}>
      <div className="row">
        <h2>{onRemit ? name : balance < 0 ? 'PASA-BUY owes you' : 'Give to PASA-BUY'}</h2>
        <span>
          {onRemit && (balance < 0 ? 'PASA-BUY owes rider ' : 'Still to remit ')}
          <strong className={onRemit ? undefined : 'riderKeep'}>{money(Math.abs(balance))}</strong>
        </span>
      </div>
      {carried !== 0 && (
        <p className="warning">
          {carried > 0 ? 'Earlier shortage' : 'Earlier overpayment'}: {money(Math.abs(carried))}
        </p>
      )}
      {waiting.map((b) => (
        <p className="notice" key={b.id}>
          {b.reference}: failed delivery. {money(b.food)} is repaid after the admin has the food.
        </p>
      ))}
      {!pending.length && <p>All completed bookings are remitted.</p>}
      {pending.length > 0 && (
        <div className="lines">
          {pending.map((b) => (
            <label className="ops-remit" key={b.id}>
              {onRemit && (
                <input
                  type="checkbox"
                  checked={!skipped.includes(b.id)}
                  onChange={() =>
                    skip(skipped.includes(b.id) ? skipped.filter((x) => x !== b.id) : [...skipped, b.id])
                  }
                />
              )}
              <span>
                <b>{b.reference}</b>
                <small>
                  {stamp(b.completedAt)} ·{' '}
                  {b.failed
                    ? 'Failed delivery · PASA-BUY repays the food'
                    : 'Collected ' +
                      money(b.collected) +
                      ' − food ' +
                      money(b.food) +
                      ' − rider pay ' +
                      money(b.riderPay)}
                </small>
              </span>
              <b>{money(b.due)}</b>
            </label>
          ))}
        </div>
      )}
      {onRemit && (pending.length > 0 || carried !== 0) && (
        <form className="stack" onSubmit={submit}>
          <div className="row">
            <span>Due for {chosen.length} selected bookings</span>
            <strong>{money(due)}</strong>
          </div>
          <div className="ops-pair">
            {' '}
            <label>
              {paying ? 'Cash paid to rider' : 'Cash received'}
              <span className="peso">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="1000000"
                  step="0.01"
                  required
                  value={received}
                  onChange={(e) => setReceived(e.target.value)}
                />
              </span>
            </label>
            <label>
              Note {differs ? '(required: amount differs)' : '(optional)'}
              <input
                maxLength={300}
                required={differs}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </div>{' '}
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy || (!chosen.length && !cash)}>
            Record remittance
          </button>
        </form>
      )}
      {remittances.length > 0 && (
        <details>
          <summary>Past remittances ({remittances.length})</summary>
          {remittances.map((m) => (
            <div className="rule" key={m.id}>
              <div className="row">
                <span>
                  {stamp(m.at)} · {m.paid ? 'Paid by' : 'Received by'} {m.adminName}
                </span>
                <b>
                  {money(m.paid || m.received)} of {money(Math.abs(m.due))}
                </b>
              </div>
              <small>
                {bookings
                  .filter((b) => b.remittanceId === m.id)
                  .map((b) => b.reference)
                  .join(', ')}
              </small>
              {m.note && <p>{m.note}</p>}
            </div>
          ))}
        </details>
      )}
    </section>
  )
}

export function useRemittances(version) {
  const [data, setData] = useState(null),
    [error, fail] = useState('')
  const load = () =>
    api('remittances')
      .then((x) => {
        setData(x)
        fail('')
      })
      .catch((e) => fail(e.message))
  useEffect(() => {
    load()
  }, [version])
  return { data, error, load }
}

// Changes when a booking ends or a repayment is confirmed, so that balances are loaded again.
export const moneyVersion = (requests) =>
  requests
    .filter(closed)
    .map((r) => r.id + (r.failure?.settledAt ?? ''))
    .join()

export function riderBalances({ bookings, remittances }) {
  const riders = new Map([...bookings, ...remittances].map((x) => [x.riderId, x.riderName]))
  return [...riders].map(([riderId, name]) => {
    const own = {
      bookings: bookings.filter((b) => b.riderId === riderId),
      remittances: remittances.filter((m) => m.riderId === riderId),
    }
    return { riderId, name, ...own, ...remitBalance(own.bookings, own.remittances) }
  })
}

export default function Remittance({ riderId, pick }) {
  const { data, error, load } = useRemittances()
  // A chosen rider can be below the list on a phone.
  useEffect(() => {
    if (riderId && data) document.getElementById('remit-' + riderId)?.focus()
  }, [riderId, !data])
  if (error && !data) return <p className="warning">{error}</p>
  if (!data) return <Skeleton label="Loading remittances" />
  const riders = riderBalances(data).sort((a, b) => Math.abs(b.due) - Math.abs(a.due))
  if (!riders.length) return <p>No completed bookings to remit yet.</p>
  const chosen = riders.find((x) => x.riderId === riderId) ?? riders[0]
  return (
    <div className="remitters">
      <section className="bookingList" aria-label="Riders">
        {riders.map((x) => (
          <button
            type="button"
            className="bookingRow"
            key={x.riderId}
            aria-current={x === chosen}
            onClick={() => pick(x.riderId)}
          >
            <span className="place">
              <b>{x.name}</b>
              <small>
                {x.due < 0
                  ? 'PASA-BUY owes this rider'
                  : x.pending.length
                    ? x.pending.length + (x.pending.length === 1 ? ' booking' : ' bookings')
                    : x.due
                      ? 'Earlier shortage'
                      : 'All remitted'}
              </small>
            </span>
            <b>{money(Math.abs(x.due))}</b>
          </button>
        ))}
      </section>
      <RiderAccount
        key={chosen.riderId}
        id={'remit-' + chosen.riderId}
        name={chosen.name}
        bookings={chosen.bookings}
        remittances={chosen.remittances}
        onRemit={async (body) => {
          // The list is sorted by amount, so keep this rider open.
          pick(chosen.riderId)
          await send('remittances', { riderId: chosen.riderId, ...body })
          await load()
        }}
      />
    </div>
  )
}
