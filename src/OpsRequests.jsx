import React, { useEffect, useState } from 'react'
import { Navigation, Phone, Plus, Trash2 } from 'lucide-react'
import { api, money, stamp, Unread } from './ui'
import { RiderLocation, trackable } from './Tracking'
import { Chat, FeeLines, ItemsList, LazyDetails, PricedList, Receipt } from './RequestParts'
import { CancelAsk, Failure, FailForm, Reassign } from './Incidents'
import { notSent, send } from './net'

const statuses = {
  open: 'Available',
  claimed: 'Review the list',
  approval: 'Waiting for customer',
  confirmed: 'Agreed · Buy now',
  purchased: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'Cancelled',
  failed: 'Delivery failed',
}
export const closed = (r) => ['completed', 'cancelled', 'failed'].includes(r.status)
const cents = (value) => Math.round(Number(value) * 100)

// Lets the existing order history, revenue and CSV views read a shopping request.
export const asOrder = (r) => ({
  ...r,
  food: r.food ?? 0,
  total: r.total ?? 0,
  originalFood: r.agreed?.food ?? r.food ?? 0,
  receipt: r.purchase?.receipt,
  purchasedAt: r.purchase?.at,
  items: (r.purchase ?? r.agreed ?? r.request).items.map((item, id) => ({
    price: 0,
    ...item,
    id,
    shop: r.reference,
  })),
})

export async function receiptJpeg(file) {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('This photo could not be read. Please take another one.')
  })
  const scale = Math.min(1, 1280 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  for (const quality of [0.8, 0.5, 0.25]) {
    const data = canvas.toDataURL('image/jpeg', quality).split(',')[1]
    if (data.length < 900000) return data
  }
  throw new Error('This photo is too large. Please take another one.')
}

export function ListForm({ request: r, act, busy }) {
  const original = r.request.items
  // Keep the prices already entered when the customer sends a list back.
  const last = r.agreed ?? r.approvals.at(-1)?.proposal
  const [rows, setRows] = useState(() =>
    last
      ? last.items.map((i) => ({ ...i, price: String(i.price / 100) }))
      : original.map((i, from) => ({ name: i.name, qty: i.qty, price: '', note: '', from }))
  )
  const [volume, setVolume] = useState(false),
    [shops, setShops] = useState(1),
    [note, setNote] = useState('')
  const change = (index, field, value) =>
    setRows(rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)))
  const food = rows.reduce((sum, row) => sum + (cents(row.price) || 0) * (Number(row.qty) || 0), 0)
  return (
    <form
      className="stack panel"
      onSubmit={(e) => {
        e.preventDefault()
        act('propose', {
          items: rows.map((row) => ({ ...row, qty: Number(row.qty), price: cents(row.price) })),
          volume,
          shops: Number(shops),
          note,
        })
      }}
    >
      <p>Check every item, enter the highest price you expect to pay, then send it for approval.</p>
      {rows.map((row, i) => (
        <div className="requestItem stack" key={i}>
          <div className="ops-listrow">
            <label>
              Qty
              <input
                aria-label={'Line ' + (i + 1) + ' quantity'}
                type="number"
                min="1"
                max="99"
                required
                value={row.qty}
                onChange={(e) => change(i, 'qty', e.target.value)}
              />
            </label>
            <label>
              Item
              <input
                aria-label={'Line ' + (i + 1) + ' item'}
                maxLength={120}
                required
                value={row.name}
                onChange={(e) => change(i, 'name', e.target.value)}
              />
            </label>
            <label>
              Each (₱)
              <input
                aria-label={'Line ' + (i + 1) + ' price'}
                type="number"
                inputMode="decimal"
                min="0.01"
                max="1000000"
                step="0.01"
                required
                value={row.price}
                onChange={(e) => change(i, 'price', e.target.value)}
              />
            </label>
            <button
              type="button"
              className="icon"
              aria-label={'Remove line ' + (i + 1)}
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
            >
              <Trash2 size={16} />
            </button>
          </div>
          <input
            aria-label={'Line ' + (i + 1) + ' note'}
            maxLength={200}
            placeholder="Brand, size or replacement note (optional)"
            value={row.note}
            onChange={(e) => change(i, 'note', e.target.value)}
          />
        </div>
      ))}
      <button
        type="button"
        className="soft"
        onClick={() => setRows([...rows, { name: '', qty: 1, price: '', note: '', from: null }])}
      >
        <Plus size={16} /> Add item
      </button>
      <label>
        Number of shops
        <input
          type="number"
          min="1"
          max="10"
          required
          value={shops}
          onChange={(e) => setShops(e.target.value)}
        />
      </label>
      <label className="ops-check">
        <input type="checkbox" checked={volume} onChange={(e) => setVolume(e.target.checked)} />
        Big volume charge
      </label>
      <label>
        Note to customer (optional)
        <input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="row">
        <b>Estimated food cost</b>
        <strong>{money(food)}</strong>
      </div>
      <div className="riderAction">
        <button className="primary" disabled={busy || !rows.length}>
          Send list for approval
        </button>
      </div>
    </form>
  )
}

export function BuyForm({ request: r, act, busy, fail }) {
  const { items } = r.agreed
  const [values, setValues] = useState(() => items.map((i) => String(i.price / 100)))
  const prices = values.map(cents)
  const higher = prices.some((p, i) => p > items[i].price)
  async function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    try {
      const photo = await receiptJpeg(form.get('photo'))
      await act('purchase', { prices, receipt: form.get('receipt'), photo })
    } catch (e) {
      fail(e.message)
    }
  }
  return (
    <form className="stack panel" onSubmit={submit}>
      <b>Type what you paid for each</b>
      {items.map((item, i) => (
        <label className="ops-price" key={i}>
          <span>
            {item.qty} × {item.name}
            <small>Agreed up to {money(item.price)} each</small>
          </span>
          <input
            aria-label={'Paid for ' + item.name}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            required
            value={values[i]}
            onChange={(e) => setValues(values.map((v, j) => (i === j ? e.target.value : v)))}
          />
        </label>
      ))}
      <div className="row">
        <b>Total paid at the store</b>
        <strong>{money(prices.reduce((sum, p, i) => sum + p * items[i].qty, 0))}</strong>
      </div>
      {higher && (
        <p className="warning">
          A price is higher than agreed. Do not pay yet. Change the agreed list first.
        </p>
      )}
      <label>
        Receipt number
        <input
          name="receipt"
          maxLength={150}
          required
          placeholder="Or “no receipt” for a market stall"
        />
      </label>
      <label>
        Photo of the receipt
        <input name="photo" type="file" accept="image/*" required />
      </label>
      <div className="riderAction">
        <button className="primary" disabled={busy || higher}>
          Save purchase
        </button>
      </div>
    </form>
  )
}

export function CollectForm({ request: r, act, busy }) {
  const [cash, setCash] = useState('')
  const change = cents(cash) - r.total
  return (
    <form
      className="stack panel"
      onSubmit={(e) => {
        e.preventDefault()
        act('deliver', { cash: cents(cash) })
      }}
    >
      <div>
        <span>Collect from {r.customerName}</span>
        <strong className="riderAmount">{money(r.total)}</strong>
        <span>
          Food {money(r.food)} + delivery {money(r.fee)}
        </span>
      </div>
      <label>
        Cash from customer (₱)
        <input
          type="number"
          inputMode="decimal"
          step="0.01"
          min={r.total / 100}
          required
          value={cash}
          onChange={(e) => setCash(e.target.value)}
        />
      </label>
      <div aria-live="polite" className="row notice riderChange">
        <b>{cash && change < 0 ? 'Still due' : 'Return change'}</b>
        <strong>{cash ? money(Math.abs(change)) : '—'}</strong>
      </div>
      <div className="riderAction">
        <button className="primary" disabled={busy || !cash || change < 0}>
          Delivered and paid
        </button>
      </div>
    </form>
  )
}

export function ReasonButton({ label, prompt, onReason, busy }) {
  const [asking, setAsking] = useState(false)
  if (!asking)
    return (
      <button type="button" className="link ops-danger" disabled={busy} onClick={() => setAsking(true)}>
        {label}
      </button>
    )
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        onReason(new FormData(e.currentTarget).get('reason'))
      }}
    >
      <label>
        {prompt}
        <input name="reason" required maxLength={300} autoFocus />
      </label>
      <div className="row">
        <button className="soft" disabled={busy}>
          Submit: {label}
        </button>
        <button type="button" className="link" onClick={() => setAsking(false)}>
          Back
        </button>
      </div>
    </form>
  )
}

// Runs one action of a booking at a time. `sent` hears which action the server accepted.
export function useAction(r, refresh, sent) {
  const [error, fail] = useState(''),
    [busy, setBusy] = useState(false)
  // The booking moved on, so the action did arrive.
  useEffect(() => fail((old) => (old === notSent ? '' : old)), [r.status, r.movedAt])
  async function act(action, body = {}) {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      await send('requests/' + r.id + '/' + action, body)
      sent?.(action)
    } catch (e) {
      fail(e.message)
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  return { act, busy, error, fail }
}

// Any booking for the admin, and finished ones for the rider. A rider's active trip is in Rider.jsx.
export function RequestTicket({ request: r, user, refresh, riders }) {
  const { act, busy, error, fail } = useAction(r, refresh)
  const admin = user.role === 'admin'
  const priced = r.proposal ?? r.purchase ?? r.agreed
  const lastReturn = r.status === 'claimed' && r.approvals?.at(-1)
  return (
    <article
      id={'Requests-' + r.id}
      tabIndex={-1}
      className="panel stack"
      aria-label={'Request ' + r.reference}
    >
      <div className="row">
        <small>
          {r.reference} · {stamp(r.createdAt)}
        </small>
        <b className="ops-status" data-status={r.status}>
          {statuses[r.status]}
        </b>
      </div>
      <div className="row">
        <h3>{r.area}</h3>
        <span>
          {r.status === 'open' ? 'Estimated delivery fee' : 'Delivery fee'} <b>{money(r.fee)}</b>
        </span>
      </div>
      {!r.failure && (
        <small>
          Rider keeps {money(r.riderPay)} · Remits {money(r.platform)} ({r.share}% of delivery)
        </small>
      )}
      {admin && (
        <div className="row">
          <b>{r.riderName || 'No rider yet'}</b>
          {r.riderPhone && (
            <a className="callLink" href={'tel:' + r.riderPhone}>
              <Phone size={15} /> {r.riderPhone}
            </a>
          )}
        </div>
      )}
      {r.store && (
        <div className="ops-contact">
          <b>Buy from: {r.store.name}</b>
          {r.store.address && <p>{r.store.address}</p>}
          <a
            href={
              'https://www.google.com/maps/dir/?api=1&destination=' +
              r.store.pin.lat +
              ',' +
              r.store.pin.lng
            }
            target="_blank"
            rel="noreferrer"
          >
            <Navigation size={15} /> Directions to store
          </a>
        </div>
      )}
      {r.pin && (
        <div className="ops-contact">
          <b>
            {r.customerName} · {r.address}
          </b>
          {r.notes && <p>{r.notes}</p>}
          <div className="row">
            <a href={'tel:' + r.phone}>
              <Phone size={15} /> {r.phone}
            </a>
            <a
              href={'https://www.google.com/maps/dir/?api=1&destination=' + r.pin.lat + ',' + r.pin.lng}
              target="_blank"
              rel="noreferrer"
            >
              <Navigation size={15} /> Directions
            </a>
          </div>
        </div>
      )}
      {!admin && r.chatClosed && (
        <small>Customer details are hidden 24 hours after a booking ends.</small>
      )}
      <CancelAsk request={r} admin={admin} act={act} busy={busy} />
      {r.failure && <Failure request={r} admin={admin} act={act} busy={busy} />}
      {admin && trackable(r) && <RiderLocation request={r} />}
      <details open={r.status === 'open' || r.status === 'claimed'}>
        <summary>Customer’s original request</summary>
        <div className="stack">
          {r.request.text && <pre className="originalRequest">{r.request.text}</pre>}
          <ItemsList items={r.request.items} />
          {r.request.instructions && <p className="notice">{r.request.instructions}</p>}
        </div>
      </details>
      {lastReturn?.decision === 'return' && (
        <p className="warning">Customer asked for changes: {lastReturn.reason}</p>
      )}
      {priced && (
        <>
          <PricedList
            list={priced}
            original={r.request.items}
            foodLabel={r.purchase ? 'Food paid' : 'Food, up to'}
          />
          {!r.failure && (
            <FeeLines
              request={r}
              extras={(r.proposal ?? r).extras}
              total={r.total ?? priced.total}
              totalLabel={r.purchase ? 'Collect in cash' : 'Estimated total'}
            />
          )}
        </>
      )}
      {r.purchase && <Receipt request={r} />}
      {admin && r.rejections?.length > 0 && (
        <details>
          <summary>Riders who passed ({r.rejections.length})</summary>
          {r.rejections.map((x, i) => (
            <p key={i}>
              {x.name} · {stamp(x.at)} ·{' '}
              {x.kind === 'release' ? 'Gave it back: ' + x.reason : 'Rejected'}
            </p>
          ))}
        </details>
      )}
      {admin && r.handovers?.length > 0 && (
        <details>
          <summary>Rider changes ({r.handovers.length})</summary>
          {r.handovers.map((x, i) => (
            <p key={i}>
              {stamp(x.at)} · {x.from.name} to {x.to?.name ?? 'any rider'} · {x.reason}
              {x.repaid > 0 && ' · New rider paid ' + money(x.repaid)}
            </p>
          ))}
        </details>
      )}
      {r.cancelReason && <p>Cancelled: {r.cancelReason}</p>}
      {admin && r.status === 'purchased' && (
        <FailForm {...{ act, busy, fail }} admin toJpeg={receiptJpeg} />
      )}
      {admin && trackable(r) && <Reassign request={r} riders={riders} act={act} busy={busy} />}
      {admin && !r.cancelAsk && ['open', 'claimed', 'approval', 'confirmed'].includes(r.status) && (
        <ReasonButton
          label="Cancel request"
          prompt="Reason for cancelling"
          busy={busy}
          onReason={(reason) => act('cancel', { reason })}
        />
      )}
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      {admin && r.riderId && (
        <LazyDetails summary="Private chat">
          <Chat request={r} user={user} />
        </LazyDetails>
      )}
      {!admin && !r.chatClosed && <Chat request={r} user={user} />}
    </article>
  )
}

function Section({ title, requests, empty, ...props }) {
  return (
    <section className="stack">
      <h2>
        {title} <small>({requests.length})</small>
      </h2>
      {requests.length ? (
        <div className="ops-queue">
          {requests.map((r) => (
            <RequestTicket key={r.id} request={r} {...props} />
          ))}
        </div>
      ) : (
        <p className="panel">{empty}</p>
      )}
    </section>
  )
}

export function PastRequests({ requests, ...props }) {
  const admin = props.user.role === 'admin'
  return (
    <div className="panel">
      {requests.map((r) => (
        <LazyDetails
          key={r.id}
          className="ops-record"
          summary={
            <>
              <span>
                <b>
                  {r.reference} · {r.area}
                </b>{' '}
                <Unread count={r.unread} />
                <small>
                  {stamp(r.completedAt ?? r.cancelledAt ?? r.failure.at)} · {statuses[r.status]}
                  {admin && ' · ' + (r.riderName || 'No rider')}
                </small>
              </span>
              <b>{r.total == null ? '—' : money(r.total)}</b>
            </>
          }
        >
          <RequestTicket request={r} {...props} />
        </LazyDetails>
      ))}
    </div>
  )
}

export function Requests({ requests, ...props }) {
  // A failed delivery stays with the active work until the food is received.
  const done = (r) => closed(r) && !(r.failure && !r.failure.settledAt)
  const past = requests.filter(done)
  return (
    <>
      <Section
        title="Requests in progress"
        requests={requests.filter((r) => !done(r) && r.status !== 'open')}
        empty="Nothing in progress."
        {...props}
      />
      <Section
        title="Shopping requests"
        requests={requests.filter((r) => r.status === 'open')}
        empty="No open shopping requests right now."
        {...props}
      />
      {past.length > 0 && (
        <section className="stack">
          <h2>
            Request history <small>({past.length})</small>
          </h2>
          <PastRequests requests={past} {...props} />
        </section>
      )}
    </>
  )
}
