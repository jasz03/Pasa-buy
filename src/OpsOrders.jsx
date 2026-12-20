import React, { useState } from 'react'
import { Bike, Clock3, MapPin, Navigation, Phone, ReceiptText } from 'lucide-react'
import { api, Breakdown, money, stamp } from './ui'

export const closed = (o) => ['completed', 'cancelled'].includes(o.status)
const statuses = {
  open: 'Available',
  claimed: 'To pickup',
  arrived: 'At shop',
  approval: 'Awaiting approval',
  purchased: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'Cancelled',
}
const cents = (value) => Math.round(Number(value) * 100)

function Purchase({ order, act, busy }) {
  const [values, setValues] = useState(() => order.items.map((i) => String(i.price / 100)))
  const prices = values.map(cents)
  const increased = prices.some((price, i) => price > order.items[i].price)
  const food = prices.reduce((sum, price, i) => sum + price * order.items[i].qty, 0)
  function submit(e) {
    e.preventDefault()
    // The API discards the reference for proposals. Only record an actual receipt after payment.
    const receipt = increased ? 'Price check before purchase' : e.currentTarget.elements.receipt.value
    act('purchase', { prices, receipt })
  }
  return (
    <form className="stack rule" onSubmit={submit}>
      <h3>Check the shop bill</h3>
      {order.items.map((item, i) => (
        <label className="ops-price" key={item.id}>
          <span>
            {item.qty} × {item.name}
            <small>Agreed at {money(item.price)} each</small>
          </span>
          <span>
            Unit price (₱)
            <input
              type="number"
              inputMode="decimal"
              min="0"
              max="1000000"
              step="0.01"
              required
              value={values[i]}
              onChange={(e) => setValues(values.map((v, j) => (i === j ? e.target.value : v)))}
            />
          </span>
        </label>
      ))}
      <div className="row">
        <b>Personal cash needed</b>
        <strong>{money(food)}</strong>
      </div>
      {increased ? (
        <p className="warning">
          Wait for approval before paying. The new COD total would be {money(food + order.fee)}.
        </p>
      ) : (
        <label>
          Receipt reference
          <input name="receipt" required maxLength={150} placeholder="Shop receipt number" />
        </label>
      )}
      <button className="primary" disabled={busy}>
        {increased ? 'Request approval' : 'Record purchase'}
      </button>
    </form>
  )
}

function Delivery({ order, act, busy }) {
  const [cash, setCash] = useState('')
  const change = cents(cash) - order.total
  return (
    <form
      className="stack rule"
      onSubmit={(e) => {
        e.preventDefault()
        act('deliver', { cash: cents(cash) })
      }}
    >
      <div className="row">
        <b>Collect at handoff</b>
        <strong>{money(order.total)}</strong>
      </div>
      <label>
        Cash received (₱)
        <input
          type="number"
          inputMode="decimal"
          step="0.01"
          min={order.total / 100}
          required
          value={cash}
          onChange={(e) => setCash(e.target.value)}
          placeholder="0.00"
        />
      </label>
      <div aria-live="polite" className="row notice">
        <b>{cash && change < 0 ? 'Still due' : 'Return change'}</b>
        <strong>{cash ? money(Math.abs(change)) : '—'}</strong>
      </div>
      {order.waitRequested && (
        <p className="warning">A wait fee is pending. Check with dispatch before collecting cash.</p>
      )}
      <button className="primary" disabled={busy || !cash || change < 0}>
        Complete delivery
      </button>
    </form>
  )
}

function Details({ order: o }) {
  return (
    <div className="stack">
      <small>
        #{o.id} · Placed {stamp(o.createdAt)} PHT
      </small>
      {o.receipt && (
        <b>
          <ReceiptText size={16} /> {o.receipt} · {stamp(o.purchasedAt)}
        </b>
      )}
      <Breakdown order={o} />
      {o.originalFood !== o.food && <small>Original food estimate {money(o.originalFood)}</small>}
      {o.status !== 'cancelled' && (
        <div className="row notice">
          <span>
            Rider pay <b>{money(o.riderPay)}</b>
          </span>
          <span>
            Platform ({o.share}%) <b>{money(o.platform)}</b>
          </span>
        </div>
      )}
    </div>
  )
}

export function History({ orders, admin }) {
  return (
    <div className="panel">
      {orders.length === 0 && <p>No matching orders.</p>}
      {orders.map((o) => (
        <details className="ops-record" key={o.id}>
          <summary>
            <span>
              <b>
                {o.items[0].shop} · {o.area}
              </b>
              <small>
                {stamp(o.completedAt ?? o.createdAt)} · {statuses[o.status]}
                {admin && ' · ' + (o.riderName || 'Unassigned')}
              </small>
            </span>
            <b>{money(o.total)}</b>
          </summary>
          {admin && <p>Customer · {o.customerName}</p>}
          <Details order={o} />
        </details>
      ))}
    </div>
  )
}

function Adjustments({ order: o, admin, act, busy, now }) {
  const charged = (code) => o.extras.some((item) => item.code === code)
  const atShop = ['arrived', 'approval'].includes(o.status)
  const elapsed = now - o.arrivedAt
  return (
    <div className="ops-actions">
      {!charged('volume') && (
        <button
          className="soft"
          disabled={busy}
          onClick={() => {
            if (
              window.confirm(
                'Add the locked big volume charge for extra handling? This increases the customer’s total.'
              )
            )
              act('volume')
          }}
        >
          Add big volume
        </button>
      )}
      {o.waitRequested ? (
        admin ? (
          <button
            className="soft"
            disabled={busy}
            title={'Requested ' + stamp(o.waitRequestedAt)}
            onClick={() => act('confirm-wait')}
          >
            Confirm wait fee
          </button>
        ) : (
          <b>Wait fee pending</b>
        )
      ) : (
        !admin &&
        atShop &&
        !charged('wait') && (
          <button className="soft" disabled={busy || elapsed <= 1800000} onClick={() => act('wait')}>
            Request wait fee
          </button>
        )
      )}
      {admin && o.status !== 'purchased' && (
        <button
          className="link ops-danger"
          disabled={busy}
          onClick={() => {
            if (window.confirm('Cancel this order for ' + o.customerName + '?')) act('cancel')
          }}
        >
          Cancel order
        </button>
      )}
      {atShop && (
        <small>
          <Clock3 size={14} /> Arrived {stamp(o.arrivedAt)} · Wait fee after 30 min
        </small>
      )}
    </div>
  )
}

function Ticket({ order: o, admin, now, refresh }) {
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  async function act(action, body = {}) {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      await api('orders/' + o.id + '/' + action, body)
    } catch (e) {
      fail(e.message)
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  const open = o.status === 'open'
  const options = { order: o, act, busy }
  return (
    <article className="panel stack">
      <div className="row">
        <small>
          #{o.id.slice(0, 8)} · {stamp(o.createdAt)}
        </small>
        <b className="ops-status">{statuses[o.status]}</b>
      </div>
      <div>
        <h3>{o.items[0].shop}</h3>
        <p>
          <MapPin size={15} /> {o.area} · Up to {Math.max(...o.items.map((i) => i.minutes))} min prep
        </p>
      </div>
      {admin && (
        <b>
          <Bike size={17} /> {o.riderName || 'Awaiting rider'}
        </b>
      )}
      {o.pin && (
        <div className="ops-contact">
          <b>
            {o.customerName} · {o.address}
          </b>
          {o.notes && <p>{o.notes}</p>}
          <div className="row">
            <a href={'tel:' + o.phone}>
              <Phone size={15} /> {o.phone}
            </a>
            <a
              href={'https://www.google.com/maps/dir/?api=1&destination=' + o.pin.lat + ',' + o.pin.lng}
              target="_blank"
              rel="noreferrer"
            >
              <Navigation size={15} /> Directions
            </a>
          </div>
        </div>
      )}
      <div className="ops-amounts">
        <span>
          <small>Food advance</small>
          <strong>{money(o.food)}</strong>
        </span>
        <span>
          <small>Rider pay</small>
          <strong>{money(o.riderPay)}</strong>
        </span>
        <span>
          <small>COD total</small>
          <strong>{money(o.total)}</strong>
        </span>
      </div>
      <details open={admin && o.extras.length > 0}>
        <summary>Order details · {o.items.reduce((sum, i) => sum + i.qty, 0)} items</summary>
        <Details order={o} />
      </details>
      {o.status === 'approval' && (
        <div className="stack warning">
          <b>Waiting for the customer. Hold payment.</b>
          {o.proposed.map((i) => (
            <span key={i.id}>
              {i.qty} × {i.name} · {money(i.price)} each
            </span>
          ))}
        </div>
      )}
      {!admin && open && (
        <button className="primary" disabled={busy} onClick={() => act('claim')}>
          Claim order
        </button>
      )}
      {!admin && o.status === 'claimed' && (
        <button className="primary" disabled={busy} onClick={() => act('arrive')}>
          Arrive at shop
        </button>
      )}
      {!admin && o.status === 'arrived' && <Purchase {...options} />}
      {!admin && o.status === 'purchased' && <Delivery {...options} key={o.total} />}
      {(admin || !open) && <Adjustments {...options} admin={admin} now={now} />}
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </article>
  )
}

export function Queue({ orders, title, ...options }) {
  return (
    <section className="stack">
      <h2>
        {title} <small>({orders.length})</small>
      </h2>
      {orders.length ? (
        <div className="ops-queue">
          {orders.map((o) => (
            <Ticket key={o.id} order={o} {...options} />
          ))}
        </div>
      ) : (
        <p className="panel">No orders here right now.</p>
      )}
    </section>
  )
}
