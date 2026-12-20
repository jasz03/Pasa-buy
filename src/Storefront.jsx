import React, { useEffect, useState } from 'react'
import {
  ArrowRight,
  Bike,
  ChevronRight,
  MapPin,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { api, Modal, money, stamp } from './ui'
import Location from './Map'
import { parseRequestText } from '../shared/requests'

const blankItem = () => ({
  name: '',
  qty: 1,
  store: '',
  brand: '',
  size: '',
  flavor: '',
  instructions: '',
  alternatives: '',
})
const fromParsed = (rows) => rows.map((row) => ({ ...blankItem(), ...row }))
const statusText = {
  open: 'Finding a rider',
  claimed: 'Rider assigned',
  arrived: 'Rider at the store',
  approval: 'Your approval is needed',
  purchased: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'Cancelled',
}
const activeStatuses = ['open', 'claimed', 'arrived', 'approval', 'purchased']

function ItemsList({ items }) {
  return (
    <div className="requestLines">
      {items.map((item, index) => {
        const brandLine = [item.brand, item.size, item.flavor].filter(Boolean).join(' · ')
        return (
          <div className="requestLine" key={index}>
            <b>{item.qty} ×</b>
            <div>
              <strong>{item.name}</strong>
              {item.store && <small>Store: {item.store}</small>}
              {brandLine && <small>{brandLine}</small>}
              {item.instructions && <small>Instruction: {item.instructions}</small>}
              {item.alternatives && <small>If unavailable: {item.alternatives}</small>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function RequestDetails({ request: r, onCancel, busy }) {
  return (
    <details className="panel requestRecord" open={activeStatuses.includes(r.status)}>
      <summary>
        <span>
          <b>{r.reference}</b>
          <small>
            {stamp(r.createdAt)} · {statusText[r.status] || r.status}
          </small>
        </span>
        <b>{money(r.fee)} delivery</b>
      </summary>
      <div className="stack">
        <div className="row">
          <b className="requestStatus" data-status={r.status}>
            {statusText[r.status] || r.status}
          </b>
          <small>
            {r.area} · {r.band} rate
          </small>
        </div>
        <div className="stack">
          <small>Your original request</small>
          <pre className="originalRequest">{r.request.text}</pre>
        </div>
        {r.request.items?.length > 0 && (
          <div className="stack">
            <small>Items for the rider to buy</small>
            <ItemsList items={r.request.items} />
          </div>
        )}
        {r.request.instructions && (
          <div className="notice">
            <b>Instructions</b>
            <p>{r.request.instructions}</p>
          </div>
        )}
        <div className="stack">
          <small>Deliver to</small>
          <b>{r.address}</b>
          {r.notes && <p>{r.notes}</p>}
        </div>
        <div className="breakdown stack">
          <div className="row">
            <span>Food · actual receipt total</span>
            <b>{r.food == null ? 'Paid to rider at cost' : money(r.food)}</b>
          </div>
          <div className="row">
            <span>
              {r.area} delivery · {r.band}
            </span>
            <b>{money(r.base)}</b>
          </div>
          {(r.extras ?? []).map((extra) => (
            <div className="row" key={extra.code}>
              <span>{extra.label}</span>
              <b>{money(extra.amount)}</b>
            </div>
          ))}
          <div className="row rule">
            <strong>Delivery fee</strong>
            <strong>{money(r.fee)}</strong>
          </div>
          {r.food != null && (
            <div className="row rule">
              <strong>Total · Cash on delivery</strong>
              <strong>{money(r.fee + r.food)}</strong>
            </div>
          )}
        </div>
        {r.status === 'open' && onCancel && (
          <button className="soft" disabled={busy} onClick={() => onCancel(r)}>
            Cancel request
          </button>
        )}
      </div>
    </details>
  )
}

export default function Storefront({ state, refresh, open, sheet, loc, setLoc, setAuth }) {
  const { user, requests = [] } = state
  const [requestText, setRequestText] = useState('')
  const [items, setItems] = useState([])
  const [instructions, setInstructions] = useState('')
  const [edited, setEdited] = useState(false)
  const [phone, setPhone] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [lastSent, setLastSent] = useState('')
  const [reqError, failReq] = useState('')
  const [reqBusy, waitReq] = useState(false)
  const close = () => open('')
  const live = requests.find((r) => activeStatuses.includes(r.status))
  const previous = requests.find((r) => r.status === 'completed')

  useEffect(() => {
    if (user?.phone) setPhone(user.phone)
  }, [user?.id])
  useEffect(() => {
    if (!loc) return
    let current = true
    async function check() {
      try {
        const { estimate } = await api('locate', { ...loc.pin, area: loc.area })
        if (current) setLoc(estimate ? { ...loc, estimate } : null)
      } catch {
        /* A fresh server quote is always required when sending the request. */
      }
    }
    check()
    const id = setInterval(check, 60000)
    return () => {
      current = false
      clearInterval(id)
    }
  }, [loc?.pin, state.settings.rain])

  function syncFromText(value) {
    setRequestText(value)
    setLastSent('')
    if (edited) return
    const parsed = parseRequestText(value)
    setItems(fromParsed(parsed.items))
    setInstructions(parsed.instructions)
  }
  function rebuild() {
    const parsed = parseRequestText(requestText)
    setItems(fromParsed(parsed.items))
    setInstructions(parsed.instructions)
    setEdited(false)
  }
  function updateItem(index, field, value) {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, [field]: value } : item)))
    setEdited(true)
  }
  function addItem() {
    setItems((current) => [...current, blankItem()])
    setEdited(true)
  }
  function removeItem(index) {
    setItems((current) => current.filter((_, i) => i !== index))
    setEdited(true)
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    fail('')
    const rows = items
      .map((item) => ({
        name: String(item.name || '').trim(),
        qty: Math.max(1, Math.min(99, Math.round(Number(item.qty) || 1))),
        store: String(item.store || '').trim(),
        brand: String(item.brand || '').trim(),
        size: String(item.size || '').trim(),
        flavor: String(item.flavor || '').trim(),
        instructions: String(item.instructions || '').trim(),
        alternatives: String(item.alternatives || '').trim(),
      }))
      .filter((item) => item.name)
    const finalItems = rows.length ? rows : fromParsed(parseRequestText(requestText).items)
    if (!finalItems.length) return fail('Tell us at least one item you want us to buy.')
    if (!user) {
      setAuth(true)
      return
    }
    if (!loc) {
      open('location')
      return
    }
    wait(true)
    try {
      const quote = await api('request-quotes', {
        pin: loc.pin,
        area: loc.area,
        address: loc.address,
        notes: loc.notes || '',
        phone: phone.trim() || user.phone,
      })
      const created = await api('requests', {
        quoteId: quote.id,
        requestText,
        items: finalItems,
        instructions: instructions.trim(),
      })
      setRequestText('')
      setItems([])
      setInstructions('')
      setEdited(false)
      setLastSent(created.reference)
      await refresh()
      open('requests')
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }

  async function cancelRequest(request) {
    if (reqBusy) return
    waitReq(true)
    failReq('')
    try {
      await api('requests/' + request.id + '/cancel', {})
      await refresh()
    } catch (e) {
      failReq(e.message)
    } finally {
      waitReq(false)
    }
  }

  return (
    <>
      <section className="requestHero">
        <img src="/ride.svg" alt="" />
        <div className="intro requestIntro">
          <span className="eyebrow">Personal shopping &amp; delivery · Trento</span>
          <h1>What would you like us to buy for you?</h1>
          <p>
            Write what you want. A rider will buy it for you, ask before any substitution or price
            change, and deliver it to your door. You do not need to know prices.
          </p>
        </div>
      </section>
      {live && (
        <button className="row live" onClick={() => open('requests')}>
          <Bike />{' '}
          {live.status === 'open'
            ? 'Your request ' + live.reference + ' is finding a rider'
            : 'Track request ' + live.reference + ' · ' + (statusText[live.status] || live.status)}{' '}
          <ChevronRight />
        </button>
      )}
      {lastSent && !live && (
        <p className="notice homeNotice" role="status">
          Request {lastSent} sent. We are finding a rider for you.{' '}
          <button type="button" className="link" onClick={() => open('requests')}>
            View my requests
          </button>
        </p>
      )}
      <div className="requestLayout">
        <form className="panel stack requestForm" onSubmit={submit}>
          <div>
            <h2>Send a shopping request</h2>
            <p>
              List every item and any instructions. Food is paid at the actual store receipt, plus the
              fixed delivery fee, when the rider hands it to you.
            </p>
          </div>
          <label>
            Your shopping request
            <textarea
              className="requestInput"
              rows="7"
              value={requestText}
              onChange={(e) => syncFromText(e.target.value)}
              placeholder={
                'Please buy the following:\n- 2 Chicken Burgers\n- 1 Large Pepperoni Pizza\n- 3 Iced Coffees\n- 1 Large Fries\n\nPlease make sure the drinks have less sugar.'
              }
            />
          </label>
          <div className="row requestListHead">
            <h3>
              Items to buy {items.length > 0 && <small>({items.length})</small>}
            </h3>
            {edited && requestText.trim() && (
              <button type="button" className="link" onClick={rebuild}>
                Rebuild list from text
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="requestHint">
              Your items will appear here as you type. You can also add items one by one.
            </p>
          ) : (
            <div className="requestItems">
              {items.map((item, index) => (
                <div className="requestItem stack" key={index}>
                  <div className="requestItemTop">
                    <label>
                      Qty
                      <input
                        aria-label={'Item ' + (index + 1) + ' quantity'}
                        type="number"
                        min="1"
                        max="99"
                        value={item.qty}
                        onChange={(e) => updateItem(index, 'qty', e.target.value)}
                      />
                    </label>
                    <label>
                      Item
                      <input
                        aria-label={'Item ' + (index + 1) + ' name'}
                        value={item.name}
                        placeholder="What should the rider buy?"
                        onChange={(e) => updateItem(index, 'name', e.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className="icon removeItem"
                      aria-label={'Remove item ' + (index + 1)}
                      onClick={() => removeItem(index)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <details className="itemOptions">
                    <summary>Store, brand, size, instructions &amp; alternatives (optional)</summary>
                    <div className="requestOptionsGrid">
                      <label>
                        Preferred store or restaurant
                        <input
                          aria-label={'Item ' + (index + 1) + ' preferred store'}
                          value={item.store}
                          placeholder="Optional"
                          onChange={(e) => updateItem(index, 'store', e.target.value)}
                        />
                      </label>
                      <label>
                        Brand
                        <input
                          aria-label={'Item ' + (index + 1) + ' brand'}
                          value={item.brand}
                          placeholder="Optional"
                          onChange={(e) => updateItem(index, 'brand', e.target.value)}
                        />
                      </label>
                      <label>
                        Size
                        <input
                          aria-label={'Item ' + (index + 1) + ' size'}
                          value={item.size}
                          placeholder="Optional"
                          onChange={(e) => updateItem(index, 'size', e.target.value)}
                        />
                      </label>
                      <label>
                        Flavor
                        <input
                          aria-label={'Item ' + (index + 1) + ' flavor'}
                          value={item.flavor}
                          placeholder="Optional"
                          onChange={(e) => updateItem(index, 'flavor', e.target.value)}
                        />
                      </label>
                      <label>
                        Special instructions
                        <input
                          aria-label={'Item ' + (index + 1) + ' instructions'}
                          value={item.instructions}
                          placeholder="Less sugar, no onions…"
                          onChange={(e) => updateItem(index, 'instructions', e.target.value)}
                        />
                      </label>
                      <label>
                        If unavailable, I accept
                        <input
                          aria-label={'Item ' + (index + 1) + ' alternative'}
                          value={item.alternatives}
                          placeholder="Alternative product or brand"
                          onChange={(e) => updateItem(index, 'alternatives', e.target.value)}
                        />
                      </label>
                    </div>
                  </details>
                </div>
              ))}
            </div>
          )}
          <button type="button" className="soft addItem" onClick={addItem}>
            <Plus size={16} /> Add another item
          </button>
          <label>
            Other instructions (optional)
            <textarea
              rows="2"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Anything else the rider should know"
            />
          </label>
          <label>
            Contact number
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="09XX XXX XXXX"
              disabled={!user}
            />
          </label>
          {!user && <small>Sign in or create a customer account when you send your request.</small>}
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          <button className="primary submitRequest" disabled={busy || !!live}>
            {busy
              ? 'Sending request…'
              : live
                ? 'You have an active request'
                : 'Send Shopping Request'}{' '}
            <ArrowRight size={17} />
          </button>
          <small className="requestAssurance">
            <ShieldCheck size={14} /> The rider records the real receipt. You approve substitutions
            or price changes before purchase. Pay cash on delivery for the actual food plus the
            delivery fee.
          </small>
        </form>
        <aside className="stack requestSide">
          <div className="panel stack locationPanel">
            <div className="row">
              <h3>
                <MapPin size={17} /> Delivery location
              </h3>
              {loc && <small>{loc.area}</small>}
            </div>
            {loc ? (
              <div className="locationSummary stack">
                <b>{loc.address}</b>
                {loc.notes && <p>{loc.notes}</p>}
                <div className="row locationFee">
                  <span>
                    {loc.area} · {loc.estimate.band} rate
                  </span>
                  <strong>{money(loc.estimate.fee)}</strong>
                </div>
                {(loc.estimate.extras ?? []).length > 0 && (
                  <small>
                    {loc.estimate.extras.map((x) => x.label + ' ' + money(x.amount)).join(' · ')}
                  </small>
                )}
                <button type="button" className="soft" onClick={() => open('location')}>
                  Change delivery location
                </button>
              </div>
            ) : (
              <>
                <p>
                  Pin where we should deliver. The fixed delivery fee comes from your service area
                  and the time of day.
                </p>
                <button type="button" className="soft" onClick={() => open('location')}>
                  <MapPin size={16} /> Set delivery location
                </button>
              </>
            )}
          </div>
          <section className="panel stack howPanel">
            <h3>How PASA-BUY works</h3>
            <ol>
              <li>You describe what you want. No menu prices needed.</li>
              <li>A rider accepts your request and opens a private chat.</li>
              <li>The rider buys the items and records the actual receipt.</li>
              <li>You approve any substitution or price change first.</li>
              <li>Pay the actual food cost plus the fixed delivery fee in cash.</li>
            </ol>
          </section>
        </aside>
      </div>
      <footer>
        Trento Poblacion · Personal shopping pilot &nbsp; / &nbsp; Fixed delivery areas ·{' '}
        <a href="https://github.com/faeldon/philippines-json-maps">
          Map data from NAMRIA, PSA &amp; OCHA via faeldon
        </a>
      </footer>
      {sheet === 'location' && (
        <Modal title="Set delivery location" wide close={close}>
          <Location
            current={loc}
            previous={previous}
            save={(x) => {
              setLoc(x)
              open('')
            }}
          />
        </Modal>
      )}
      {sheet === 'requests' && (
        <Modal title="My requests" wide close={close}>
          <div className="stack">
            {reqError && (
              <p role="alert" className="warning">
                {reqError}
              </p>
            )}
            {requests.length === 0 ? (
              <p>You haven’t sent a shopping request yet.</p>
            ) : (
              requests.map((r) => (
                <RequestDetails key={r.id} request={r} busy={reqBusy} onCancel={cancelRequest} />
              ))
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
