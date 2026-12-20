import React, { useState, useEffect } from 'react'
import { api, Breakdown, money, stamp } from './ui'
export function Checkout({ state, loc, items, done }) {
  const [q, setQ] = useState(null),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [now, tick] = useState(Date.now)
  const [phone, setPhone] = useState(state.user.phone || '')
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(t)
  }, [])
  const remaining = Math.max(0, Math.ceil((q?.expiresAt - now - state.offset) / 1000))
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    fail('')
    wait(true)
    try {
      if (q && remaining > 0) {
        await api('orders', { quoteId: q.id })
        done()
        return
      }
      const { address, pin, area, notes } = loc
      const data = await api('quotes', {
        address,
        pin,
        area,
        notes,
        phone,
        items: items.map(({ id, qty }) => ({ id, qty })),
      })
      tick(Date.now())
      setQ(data)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <div className="notice">
        <b>
          {loc.address} · {loc.area}
        </b>
        <p>{loc.notes}</p>
      </div>
      <label>
        Contact number
        <input
          type="tel"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          disabled={!!q}
        />
      </label>
      <h3>{items[0]?.shop}</h3>
      {q ? (
        <>
          <Breakdown order={q} />
          <div className={remaining ? 'notice' : 'warning'}>
            {remaining
              ? 'Locked until ' +
                new Date(q.expiresAt).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila' }) +
                ' PHT · ' +
                Math.floor(remaining / 60) +
                ':' +
                String(remaining % 60).padStart(2, '0')
              : 'Quote expired. Refresh the price to continue.'}
          </div>
        </>
      ) : (
        items.map((i) => (
          <div className="row" key={i.id}>
            <span>
              {i.qty} × {i.name}
            </span>
            <b>{money(i.qty * i.price)}</b>
          </div>
        ))
      )}
      <small>
        Pay the rider for the actual food and delivery at handoff. Higher food prices require your
        approval.{' '}
        {state.settings.charges.volume.enabled &&
          'Big volume may add ' + money(state.settings.charges.volume.amount) + '. '}
        {state.settings.charges.wait.enabled &&
          'A confirmed pickup wait over 30 minutes may add ' +
            money(state.settings.charges.wait.amount) +
            ' once.'}
      </small>
      {error && <p className="warning">{error}</p>}
      <button className="primary" disabled={busy}>
        {busy
          ? 'Working…'
          : q
            ? remaining
              ? 'Place order · ' + money(q.total)
              : 'Refresh quote'
            : 'Get delivery quote'}
      </button>
    </form>
  )
}
function saveReceipt(order) {
  const lines = [
    'PasaBuy · Cash on delivery',
    order.id,
    stamp(order.completedAt) + ' PHT',
    order.items[0].shop,
    'Purchase reference ' + order.receipt,
    order.area + ' · ' + order.address,
    '',
    ...order.items.map(
      (i) => i.qty + ' × ' + i.name + ' @ ' + money(i.price) + ' = ' + money(i.price * i.qty)
    ),
    'Food subtotal ' + money(order.food),
    'Delivery · ' + order.band + ' ' + money(order.base),
    ...order.extras.map((e) => e.label + ' ' + money(e.amount)),
    'Total ' + money(order.total),
    'Cash received ' + money(order.cash),
    'Change ' + money(order.change),
  ]
  const link = document.createElement('a')
  link.download = 'PasaBuy-' + order.id + '.txt'
  link.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
export function History({ state, refresh }) {
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  async function act(o, a) {
    wait(true)
    fail('')
    try {
      await api('orders/' + o.id + '/' + a, { proposalId: o.proposalId })
      await refresh()
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="stack">
      {error && <p className="warning">{error}</p>}
      {!state.orders.length && <p>You haven’t placed any orders yet.</p>}
      {state.orders.map((o, i) => (
        <details
          className="panel"
          key={o.id}
          open={!i || !['completed', 'cancelled'].includes(o.status)}
        >
          <summary>
            <b>
              {o.items[0].shop} · {money(o.total)}
            </b>
            <p>
              {stamp(o.createdAt)} · {o.status}
            </p>
          </summary>
          <div className="stack orderinfo">
            <small>
              #{o.id} · {o.address}
            </small>
            <div className="notice">
              {
                {
                  open: 'Finding a rider',
                  claimed: 'Rider assigned',
                  arrived: 'Rider at the restaurant',
                  approval: 'Your approval is needed',
                  purchased: 'Food purchased · on the way',
                  completed: 'Delivered',
                  cancelled: 'Cancelled',
                }[o.status]
              }
              {o.riderName ? ' · ' + o.riderName : ''}
            </div>
            {o.status === 'approval' && (
              <section className="warning stack">
                <b>New prices at pickup</b>
                {o.proposed.map((p, j) => (
                  <div key={p.id}>
                    {p.name} × {p.qty} · {money(o.items[j].price)} → {money(p.price)} each
                  </div>
                ))}
                <b>Revised total {money(o.fee + o.proposed.reduce((s, x) => s + x.qty * x.price, 0))}</b>
                <div className="row">
                  <button className="soft" disabled={busy} onClick={() => act(o, 'reject')}>
                    Reject
                  </button>
                  <button className="primary" disabled={busy} onClick={() => act(o, 'approve')}>
                    Approve prices
                  </button>
                </div>
              </section>
            )}
            {o.receipt && <p>Purchase reference · {o.receipt}</p>}
            <Breakdown order={o} />
            {o.status === 'completed' && (
              <button className="soft" onClick={() => saveReceipt(o)}>
                Save receipt
              </button>
            )}
            {o.originalFood !== o.food && o.originalFood != null && (
              <small>Original food estimate {money(o.originalFood)}</small>
            )}
            {o.status === 'open' && (
              <button className="soft" disabled={busy} onClick={() => act(o, 'cancel')}>
                Cancel order
              </button>
            )}
          </div>
        </details>
      ))}
    </div>
  )
}
