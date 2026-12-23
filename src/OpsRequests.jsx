import React, { useEffect, useRef, useState } from 'react'
import { Phone, Plus, Trash2 } from 'lucide-react'
import { money, stamp, Unread } from './ui'
import { Chat, FeeLines, ItemsList, LazyDetails, PhotoField, PricedList, Receipt } from './RequestParts'
import { Failure } from './Incidents'
import { DetailsRemoved } from './Support'
import { notSent, send } from './net'
import { askedItems } from '../shared/requests'

const statuses = {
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

// `side` is the longest side in pixels and `most` the most base64 letters.
export async function receiptJpeg(file, side = 1280, most = 900000) {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('This photo could not be read. Please take another one.')
  })
  const canvas = document.createElement('canvas')
  for (const size of [side, side * 0.7]) {
    const scale = Math.min(1, size / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.8, 0.5, 0.25]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1]
      if (data.length < most) return data
    }
  }
  throw new Error('This photo is too large. Please take another one.')
}

export const Problem = ({ text }) =>
  text ? (
    <p role="alert" className="warning">
      {text}
    </p>
  ) : null

// What the customer asked about one item, beside the name and quantity.
const asked = (item) =>
  item &&
  [
    item.store && 'Store: ' + item.store,
    item.brand,
    item.size,
    item.flavor,
    item.instructions,
    item.alternatives && 'If unavailable: ' + item.alternatives,
  ]
    .filter(Boolean)
    .join(' · ')

// A browser cannot point at a wrong field inside a closed part, and would then do nothing.
const openInvalid = (e) => (e.currentTarget.open = true)

// The customer's changed list, with the prices already typed for the same items.
const withPrices = (items, priced) =>
  items.map((i) => ({
    ...i,
    price: priced.find((x) => x.name.toLowerCase() === i.name.toLowerCase())?.price ?? '',
  }))

export function ListForm({ request: r, act, busy, error, again }) {
  const original = askedItems(r)
  const { wanted } = r
  const [rows, setRows] = useState(() => {
    // Keep the prices already entered when the customer sends a list back.
    const last = r.agreed ?? r.approvals.at(-1)?.proposal
    const priced = last?.items.map((i) => ({ ...i, price: String(i.price / 100) }))
    if (wanted && !(last?.at > wanted.at)) return withPrices(wanted.items, priced ?? [])
    return priced ?? original.map((i, from) => ({ name: i.name, qty: i.qty, price: '', note: '', from }))
  })
  const shown = useRef(wanted?.id)
  useEffect(() => {
    if (!wanted || shown.current === wanted.id) return
    shown.current = wanted.id
    setRows((typed) => withPrices(wanted.items, typed))
  }, [wanted?.id])
  // The last line added by the rider starts open.
  const [added, setAdded] = useState(null)
  const [volume, setVolume] = useState(false),
    [shops, setShops] = useState(1),
    [note, setNote] = useState('')
  const change = (index, field, value) =>
    setRows(rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)))
  const food = rows.reduce((sum, row) => sum + (cents(row.price) || 0) * (Number(row.qty) || 0), 0)
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        act('propose', {
          items: rows.map((row) => ({ ...row, qty: Number(row.qty), price: cents(row.price) })),
          volume,
          shops: Number(shops),
          note,
          wantedId: wanted?.id,
        })
      }}
    >
      <p>Enter the highest price you expect for each.</p>
      <div className="lines">
        {rows.map((row, i) => (
          <div className="priceRow" key={i}>
            <details open={added === i || undefined} onInvalidCapture={openInvalid}>
              <summary>
                <b>{row.name ? row.qty + ' × ' + row.name : 'New item'}</b>
                {asked(original[row.from]) && <small>{asked(original[row.from])}</small>}
                <small>{row.note || 'Change, remove or add a note'}</small>
              </summary>
              <div className="stack">
                <div className="ops-listrow">
                  <label>
                    Qty
                    <input
                      aria-label={'Line ' + (i + 1) + ' quantity'}
                      type="number"
                      inputMode="numeric"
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
                </div>
                <label>
                  Brand, size or replacement note (optional)
                  <input
                    aria-label={'Line ' + (i + 1) + ' note'}
                    maxLength={200}
                    value={row.note}
                    onChange={(e) => change(i, 'note', e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="soft"
                  aria-label={'Remove line ' + (i + 1)}
                  onClick={() => {
                    setAdded(null)
                    setRows(rows.filter((_, j) => j !== i))
                  }}
                >
                  <Trash2 size={18} /> Remove item
                </button>
              </div>
            </details>
            <span className="peso">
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
            </span>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="link addLine"
        onClick={() => {
          setAdded(rows.length)
          setRows([...rows, { name: '', qty: 1, price: '', note: '', from: null }])
        }}
      >
        <Plus size={18} /> Add item
      </button>
      <div className="lines">
        <details onInvalidCapture={openInvalid}>
          <summary>
            <span>
              Shops, big volume and note
              <small>
                {shops} {Number(shops) === 1 ? 'shop' : 'shops'}
                {volume && ' · Big volume charge'}
                {note && ' · Note added'}
              </small>
            </span>
          </summary>
          <div className="stack">
            <label>
              Number of shops
              <input
                type="number"
                inputMode="numeric"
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
          </div>
        </details>
      </div>
      <div className="row">
        <b>Estimated food cost</b>
        <strong>{money(food)}</strong>
      </div>
      {r.foodLimit && food > r.foodLimit && (
        <p className="warning">
          Food is limited to {money(r.foodLimit)} per booking. Agree on a shorter list with the customer.
        </p>
      )}
      <div className="riderAction">
        <Problem text={error} />
        <button className="primary" disabled={busy || !rows.length}>
          {again === 'propose' ? 'Try again' : 'Send list for approval'}
        </button>
      </div>
    </form>
  )
}

export function BuyForm({ request: r, act, busy, fail, error, again, revise }) {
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
    <form className="stack" onSubmit={submit}>
      <p>Type what you paid for each.</p>
      <div className="lines">
        {items.map((item, i) => (
          <label className="priceRow" key={i}>
            <span>
              <b>
                {item.qty} × {item.name}
              </b>
              <small>Agreed up to {money(item.price)} each</small>
              {item.note && <small>{item.note}</small>}
            </span>
            <span className="peso">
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
            </span>
          </label>
        ))}
      </div>
      <div className="row">
        <b>Total paid at the store</b>
        <strong>{money(prices.reduce((sum, p, i) => sum + p * items[i].qty, 0))}</strong>
      </div>
      {higher && (
        <p className="warning">
          <b>A price is higher than agreed.</b> Do not pay yet. The customer must agree first.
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
      <PhotoField label="Photo of the receipt" required />
      <div className="riderAction">
        <Problem text={error} />
        {higher ? (
          <button type="button" className="primary" key="change" disabled={busy} onClick={revise}>
            Change the list
          </button>
        ) : (
          <button className="primary" key="save" disabled={busy}>
            {again === 'purchase' ? 'Try again' : 'Save purchase'}
          </button>
        )}
      </div>
    </form>
  )
}

export function CollectForm({ request: r, act, busy, error, again }) {
  const [cash, setCash] = useState('')
  const change = cents(cash) - r.total
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        act('deliver', { cash: cents(cash) })
      }}
    >
      <h1 className="plain">
        <span>Collect from {r.customerName}</span>
        <strong className="riderAmount">{money(r.total)}</strong>
        <small>
          Food {money(r.food)} + delivery {money(r.fee)}
        </small>
      </h1>
      <label>
        Cash from customer
        <span className="peso">
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min={r.total / 100}
            required
            value={cash}
            onChange={(e) => setCash(e.target.value)}
          />
        </span>
      </label>
      <div aria-live="polite" className="row notice riderChange">
        <b>{cash && change < 0 ? 'Still due' : 'Return change'}</b>
        <strong>{cash ? money(Math.abs(change)) : '—'}</strong>
      </div>
      <div className="riderAction">
        <Problem text={error} />
        <button className="primary" disabled={busy || !cash || change < 0}>
          {again === 'deliver' ? 'Try again' : 'Delivered and paid'}
        </button>
      </div>
    </form>
  )
}

// `confirm` is a statement that must be ticked before sending.
export function ReasonButton({ label, prompt, confirm, onReason, busy }) {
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
      {confirm && (
        <label className="ops-check">
          <input type="checkbox" required />
          {confirm}
        </label>
      )}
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
// `again` is the action that got no reply, so that its own button can say Try again.
export function useAction(r, refresh, sent) {
  const [error, fail] = useState(''),
    [failed, setFailed] = useState(''),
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
      setFailed(action)
      fail(e.message)
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  return { act, busy, error, fail, again: error === notSent && failed }
}

// A rider's finished booking. The active trip is in Rider.jsx, the admin's view in Bookings.jsx.
function RequestTicket({ request: r, user }) {
  const priced = r.proposal ?? r.purchase ?? r.agreed
  return (
    <article className="stack" aria-label={'Request ' + r.reference}>
      {!r.failure && (
        <small>
          Rider keeps {money(r.riderPay)} · Remits {money(r.platform)} ({r.share}% of delivery)
        </small>
      )}
      {r.store && (
        <div className="ops-contact">
          <b>Buy from: {r.store.name}</b>
          {r.store.address && <p>{r.store.address}</p>}
        </div>
      )}
      {r.pin && (
        <div className="ops-contact">
          <b>
            {r.customerName} · {r.address}
          </b>
          {r.notes && <p>{r.notes}</p>}
          <a href={'tel:' + r.phone}>
            <Phone size={15} /> {r.phone}
          </a>
        </div>
      )}
      {r.chatClosed && !r.erasedAt && (
        <small>Customer details are hidden 24 hours after a booking ends.</small>
      )}
      {r.failure && <Failure request={r} />}
      <DetailsRemoved request={r} />
      {!r.erasedAt && (
        <details>
          <summary>Customer’s original request</summary>
          <div className="stack">
            {r.request.text && <pre className="originalRequest">{r.request.text}</pre>}
            <ItemsList items={r.request.items} />
            {r.request.instructions && <p className="notice">{r.request.instructions}</p>}
          </div>
        </details>
      )}
      {priced && (
        <PricedList list={priced} request={r} foodLabel={r.purchase ? 'Food paid' : 'Food, up to'} />
      )}
      {priced && !r.failure && (
        <FeeLines request={r} total={r.total ?? priced.total} totalLabel="Total" />
      )}
      {r.purchase && <Receipt request={r} />}
      {r.cancelReason && <p>Cancelled: {r.cancelReason}</p>}
      {!r.chatClosed && <Chat request={r} user={user} />}
    </article>
  )
}

export function PastRequests({ requests, user }) {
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
                </small>
              </span>
              {r.total != null && <b>{money(r.total)}</b>}
            </>
          }
        >
          <RequestTicket request={r} user={user} />
        </LazyDetails>
      ))}
    </div>
  )
}
