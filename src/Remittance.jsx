import React, { useEffect, useState } from 'react'
import { api, money, stamp } from './ui'
import { send } from './net'

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0)

function RiderAccount({ name, bookings, remittances, onRemit }) {
  const pending = bookings.filter((b) => !b.remittanceId && !b.waiting)
  const waiting = bookings.filter((b) => b.waiting)
  const [skipped, skip] = useState([]),
    [received, setReceived] = useState(''),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, fail] = useState('')
  const chosen = pending.filter((b) => !skipped.includes(b.id))
  const due = sum(chosen, 'due')
  // Shortages (positive) or overpayments (negative) left from earlier remittances.
  const carried = sum(remittances, 'due') - sum(remittances, 'received') + sum(remittances, 'paid')
  const balance = sum(pending, 'due') + carried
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
    <section className="panel stack" aria-label={'Remittance for ' + name}>
      <div className="row">
        <h2>{name}</h2>
        <span>
          {balance < 0 ? 'PASA-BUY owes rider' : 'Still to remit'}{' '}
          <strong>{money(Math.abs(balance))}</strong>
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
      {onRemit && (pending.length > 0 || carried !== 0) && (
        <form className="stack rule" onSubmit={submit}>
          <div className="row">
            <span>Due for {chosen.length} selected bookings</span>
            <strong>{money(due)}</strong>
          </div>
          <label>
            {paying ? 'Cash paid to rider (₱)' : 'Cash received (₱)'}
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

export default function Remittance({ user, version }) {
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
  if (error) return <p className="warning">{error}</p>
  if (!data) return <p>Loading remittances…</p>
  const riders = new Map([...data.bookings, ...data.remittances].map((x) => [x.riderId, x.riderName]))
  if (!riders.size) return <p className="panel">No completed bookings to remit yet.</p>
  return [...riders].map(([riderId, name]) => (
    <RiderAccount
      key={riderId}
      name={name}
      bookings={data.bookings.filter((b) => b.riderId === riderId)}
      remittances={data.remittances.filter((m) => m.riderId === riderId)}
      onRemit={
        user.role === 'admin'
          ? async (body) => {
              await send('remittances', { riderId, ...body })
              await load()
            }
          : undefined
      }
    />
  ))
}
