import React, { useEffect, useState } from 'react'
import { Bike, ChevronRight, MapPin, Phone, Plus, ShieldCheck, Store, Trash2 } from 'lucide-react'
import { api, Modal, money, stamp, Unread } from './ui'
import Location, { MapView } from './Map'
import { RiderLocation, trackable } from './Tracking'
import {
  Chat,
  FeeLines,
  ItemsList,
  LazyDetails,
  PricedList,
  Receipt,
  statusText,
  UnreadMessages,
} from './RequestParts'
import { AlertSettings } from './Alerts'
import { ReportProblem, Support } from './Support'
import { blankItem, mergeItems, parseRequestText } from '../shared/requests'
import { minutesInStep, waitText } from '../shared/attention'
import { notSent, poll, readDraft, saveDraft, send } from './net'

export const isActive = (r) => !['completed', 'cancelled', 'failed'].includes(r.status)

const availabilityText = {
  free: 'A rider is available now.',
  busy: 'All riders are on a trip, so this may take longer.',
  none: 'No rider is online now, so this may take longer. You can still send your request.',
}

// The four stages after sending, as shown while tracking a request.
function Steps({ status }) {
  const names = ['Find rider', 'Agree list', 'Buy', 'Deliver']
  const done = { open: 0, claimed: 1, approval: 1, confirmed: 2, purchased: 3, completed: 4 }[status]
  if (done === undefined) return null
  return (
    <span className="steps" role="img" aria-label={done + ' of 4 steps done'}>
      {names.map((name, i) => (
        <span key={name} data-state={i < done ? 'done' : i === done ? 'now' : undefined}>
          {name}
        </span>
      ))}
    </span>
  )
}

function Decision({ request: r, act, busy }) {
  const [changing, setChanging] = useState(false)
  const { proposal } = r
  return (
    <div className="stack notice">
      <h3>{r.riderName} checked your list. Is this correct?</h3>
      <PricedList list={proposal} original={r.request.items} foodLabel="Food, up to" />
      <FeeLines
        request={r}
        extras={proposal.extras}
        total={proposal.total}
        totalLabel="Most you will pay in cash"
      />
      <p>The rider buys only after you agree. You pay the actual receipt amount on delivery.</p>
      {changing ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            const reason = new FormData(e.currentTarget).get('reason')
            act(r, 'return', { proposalId: proposal.id, reason })
          }}
        >
          <label>
            What should the rider change?
            <input name="reason" required maxLength={300} autoFocus />
          </label>
          <button className="soft" disabled={busy}>
            Send back to rider
          </button>
        </form>
      ) : (
        <button className="soft" disabled={busy} onClick={() => setChanging(true)}>
          Ask for changes
        </button>
      )}
      <button
        className="primary"
        disabled={busy}
        onClick={() => act(r, 'approve', { proposalId: proposal.id })}
      >
        Yes, buy this list
      </button>
    </div>
  )
}

// Shown when no rider accepted in time. "Keep waiting" hides it for the same time again.
function NoRider({ request: r, now, limit, act, busy }) {
  const waited = minutesInStep(r, now)
  const [hiddenUntil, setHiddenUntil] = useState(0)
  if (r.status !== 'open' || waited < Math.max(limit, hiddenUntil)) return null
  return (
    <div className="warning stack" role="status">
      <p>
        <b>No rider yet.</b> We have been looking for {waitText(waited)}. You can keep waiting, or cancel
        for free.
      </p>
      <div className="row">
        <button className="primary" onClick={() => setHiddenUntil(waited + limit)}>
          Keep waiting
        </button>
        <button className="soft" disabled={busy} onClick={() => act(r, 'cancel')}>
          Cancel
        </button>
      </div>
    </div>
  )
}

function AskCancel({ request: r, act, busy }) {
  const [asking, setAsking] = useState(false)
  const last = r.cancelAsks?.at(-1)
  if (r.cancelAsk)
    return (
      <p className="notice" role="status">
        You asked to cancel. Please wait for the admin’s answer.
      </p>
    )
  return (
    <>
      {isActive(r) && last?.reply && (
        <p className="notice">Your booking was not cancelled: {last.reply}</p>
      )}
      {['claimed', 'approval', 'confirmed'].includes(r.status) &&
        (asking ? (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const reason = new FormData(e.currentTarget).get('reason')
              act(r, 'ask-cancel', { reason }).then((done) => done && setAsking(false))
            }}
          >
            <label>
              Why do you want to cancel?
              <input name="reason" required maxLength={300} autoFocus />
            </label>
            <small>The admin decides. You cannot cancel once the food is bought.</small>
            <div className="row">
              <button className="soft" disabled={busy}>
                Send to admin
              </button>
              <button type="button" className="link" onClick={() => setAsking(false)}>
                Back
              </button>
            </div>
          </form>
        ) : (
          <button className="soft" disabled={busy} onClick={() => setAsking(true)}>
            Ask to cancel
          </button>
        ))}
    </>
  )
}

function RequestDetails({ request: r, user, act, busy, now, limits }) {
  const priced = r.purchase ?? r.agreed
  return (
    <details className="panel requestRecord" open={isActive(r)}>
      <summary>
        <span>
          <b>{r.reference}</b>
          <small>
            {stamp(r.createdAt)} · {statusText[r.status]}
            {r.reports && (r.reports.at(-1).closedAt ? ' · Problem answered' : ' · Problem reported')}
          </small>
        </span>
        <b>{r.failure ? 'Not paid' : r.total == null ? money(r.fee) + ' delivery' : money(r.total)}</b>
      </summary>
      <div className="stack">
        <div className="row">
          <b className="requestStatus" data-status={r.status}>
            {statusText[r.status]}
          </b>
          <small>{r.riderName ? 'Rider: ' + r.riderName : r.area + ' · ' + r.band + ' rate'}</small>
        </div>
        <UnreadMessages request={r} />
        {r.riderPhone && (
          <a className="callLink" href={'tel:' + r.riderPhone}>
            <Phone size={17} /> Call {r.riderName} · {r.riderPhone}
          </a>
        )}
        <Steps status={r.status} />
        {r.status === 'approval' && <Decision request={r} act={act} busy={busy} key={r.proposal.id} />}
        <NoRider request={r} now={now} limit={limits.unclaimed} act={act} busy={busy} />
        {r.failure && (
          <p className="warning">
            The rider could not finish this delivery, so the booking is closed. You were not charged.
          </p>
        )}
        {r.cancelReason && <p className="warning">Cancelled: {r.cancelReason}</p>}
        {trackable(r) && <RiderLocation request={r} />}
        <div className="stack">
          <small>Your original request</small>
          {r.request.text && <pre className="originalRequest">{r.request.text}</pre>}
        </div>
        {!priced && (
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
        {r.store && (
          <div className="place">
            <small>Buy from</small>
            <b>{r.store.name}</b>
            {r.store.address && <p>{r.store.address}</p>}
          </div>
        )}
        <div className="place">
          <small>Deliver to</small>
          <b>{r.address}</b>
          {r.notes && <p>{r.notes}</p>}
        </div>
        {priced && (
          <div className="stack">
            <small>{r.purchase ? 'What the rider bought' : 'The list you agreed to'}</small>
            <PricedList
              list={priced}
              original={r.request.items}
              foodLabel={r.purchase ? 'Food · actual receipt total' : 'Food, up to'}
            />
          </div>
        )}
        {r.purchase && <Receipt request={r} />}
        {r.status !== 'approval' && !r.failure && (
          <FeeLines
            request={r}
            total={r.total ?? priced?.total ?? r.fee}
            totalLabel={
              r.purchase
                ? 'Total · Cash on delivery'
                : priced
                  ? 'Most you will pay in cash'
                  : 'Delivery fee'
            }
          />
        )}
        {r.riderId &&
          (isActive(r) ? (
            <Chat request={r} user={user} />
          ) : (
            <LazyDetails
              summary={
                <>
                  Private chat <Unread count={r.unread} />
                </>
              }
            >
              <Chat request={r} user={user} />
            </LazyDetails>
          ))}
        {r.status === 'open' && (
          <button className="soft" disabled={busy} onClick={() => act(r, 'cancel')}>
            Cancel request
          </button>
        )}
        <AskCancel request={r} act={act} busy={busy} />
        <ReportProblem request={r} act={act} busy={busy} />
      </div>
    </details>
  )
}

export default function Storefront({ state, refresh, open, sheet, loc, setLoc, setAuth }) {
  const { user, requests = [] } = state
  const [draft] = useState(readDraft)
  const [requestText, setRequestText] = useState(draft.requestText ?? '')
  const [items, setItems] = useState(draft.items ?? [])
  const [instructions, setInstructions] = useState(draft.instructions ?? '')
  const [ownInstructions, setOwnInstructions] = useState(draft.ownInstructions ?? false)
  const [shop, setShop] = useState(draft.shop ?? null)
  // The quote and content of a request that got no reply yet.
  const [sending, setSending] = useState(draft.sending ?? null)
  const shownItems = items.filter((item) => !item.hidden)
  const edited = items.some((item) => item.hidden || item.touched?.length)
  const [phone, setPhone] = useState(draft.phone ?? '')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [lastSent, setLastSent] = useState('')
  const [reqError, failReq] = useState('')
  const [reqBusy, waitReq] = useState(false)
  const close = () => open('')
  const live = requests.find(isActive)
  const { closed } = state.service
  const previous = requests.find((r) => r.status === 'completed')

  useEffect(() => {
    if (user?.phone) setPhone((own) => own || user.phone)
  }, [user?.id])
  useEffect(() => {
    saveDraft({ requestText, items, instructions, ownInstructions, shop, loc, phone, sending })
  }, [requestText, items, instructions, ownInstructions, shop, loc, phone, sending])
  // The reply was lost, but the request did arrive: do not offer to send it again.
  const arrived = sending && requests.find((r) => r.quoteId === sending.quote.id)
  useEffect(() => {
    if (arrived) finish(arrived.reference)
  }, [arrived?.id])
  useEffect(() => failReq((old) => (old === notSent ? '' : old)), [live?.status, live?.movedAt])
  useEffect(() => {
    if (!loc) return
    let current = true
    async function check() {
      try {
        const { estimate } = await api('locate', { ...loc.pin, area: loc.area })
        if (!current) return
        setLoc(estimate ? { ...loc, estimate } : null)
        if (!estimate)
          fail('We can no longer confirm the delivery area for your pin. Please set it again.')
      } catch {
        /* A fresh server quote is always required when sending the request. */
      }
    }
    const stop = poll(check, 60000)
    return () => {
      current = false
      stop()
    }
  }, [loc?.pin, state.settings.rain])

  function syncFromText(value) {
    setRequestText(value)
    setLastSent('')
    const parsed = parseRequestText(value)
    setItems((current) => mergeItems(current, parsed.items))
    if (!ownInstructions) setInstructions(parsed.instructions)
  }
  function rebuild() {
    const parsed = parseRequestText(requestText)
    setItems(mergeItems([], parsed.items))
    setInstructions(parsed.instructions)
    setOwnInstructions(false)
  }
  function updateItem(target, field, value) {
    const touched = ['name', 'qty'].includes(field) ? [...(target.touched ?? []), field] : target.touched
    setItems((current) =>
      current.map((item) => (item === target ? { ...item, [field]: value, touched } : item))
    )
  }
  function addItem() {
    setItems((current) => [...current, blankItem()])
  }
  function removeItem(target) {
    setItems((current) =>
      current.flatMap((item) =>
        item !== target ? item : item.source === undefined ? [] : { ...item, hidden: true }
      )
    )
  }

  function finish(reference) {
    setSending(null)
    setRequestText('')
    setItems([])
    setInstructions('')
    setOwnInstructions(false)
    setShop(null)
    fail('')
    setLastSent(reference)
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    fail('')
    const rows = shownItems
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
    if (!rows.length) return fail('Tell us at least one item you want us to buy.')
    if (!user) {
      setAuth(true)
      return
    }
    if (!shop) {
      open('store')
      return
    }
    if (!loc) {
      open('location')
      return
    }
    const place = {
      store: { name: shop.name, pin: shop.pin, address: shop.address },
      pin: loc.pin,
      area: loc.area,
      address: loc.address,
      notes: loc.notes || '',
      phone: phone.trim() || user.phone,
    }
    const list = { requestText, items: rows, instructions: instructions.trim() }
    const content = JSON.stringify([place, list])
    const sendList = async (quote) => {
      const created = await send('requests', { quoteId: quote.id, ...list })
      finish(created.reference)
      await refresh()
      open('requests')
    }
    wait(true)
    try {
      // The server accepts one request per quote, so the same quote cannot be sent twice.
      if (sending?.content === content) {
        try {
          return await sendList(sending.quote)
        } catch (e) {
          if (e.lost) throw e
          // It never arrived and the quote has expired. Continue with a new one.
        }
      }
      const quote = await send('request-quotes', place)
      // The customer must see the exact fee before sending, for example after the 6 PM night rate starts.
      if (quote.fee !== loc.estimate.fee) {
        setLoc({ ...loc, estimate: quote })
        return fail(
          'The delivery fee is now ' +
            money(quote.fee) +
            ' (' +
            quote.band +
            ' rate). Check it, then send again.'
        )
      }
      setSending({ quote: { id: quote.id }, content })
      await sendList(quote)
    } catch (e) {
      if (!e.lost) setSending(null)
      fail(e.message)
      refresh()
    } finally {
      wait(false)
    }
  }

  async function act(request, action, body = {}) {
    if (reqBusy) return
    waitReq(true)
    failReq('')
    try {
      await send('requests/' + request.id + '/' + action, body)
      return true
    } catch (e) {
      failReq(e.message)
    } finally {
      await refresh()
      waitReq(false)
    }
  }

  return (
    <>
      <section className="band">
        <div className="wrap">
          <h1>What would you like us to buy for you?</h1>
          <p>
            Write what you want. A rider buys it, asks before any substitution or price change, and
            delivers it to your door. You do not need to know prices.
          </p>
        </div>
      </section>
      <div className="wrap shopBody">
        {live && (
          <button className="live" data-status={live.status} onClick={() => open('requests')}>
            <Bike />
            <span>
              <b>
                {live.status === 'open'
                  ? (minutesInStep(live, state.serverTime) >= state.settings.limits.unclaimed
                      ? 'No rider yet for '
                      : 'Finding a rider for ') + live.reference
                  : 'Track request ' + live.reference + ' · ' + (statusText[live.status] || live.status)}
              </b>
              <Steps status={live.status} />
            </span>
            <ChevronRight />
          </button>
        )}
        {closed && (
          <p className="warning" role="status">
            {closed}
          </p>
        )}
        <section className="panel trip" aria-label="Store and delivery locations">
          <button
            type="button"
            className="tripRow storePanel"
            aria-label={shop ? 'Change store' : 'Set store location'}
            aria-describedby="trip-store"
            onClick={() => open('store')}
          >
            <span className="tripIcon">
              <Store size={19} />
            </span>
            <span id="trip-store">
              <small>Buy from</small>
              <b>{shop ? shop.name : 'Which store?'}</b>
              <small>{shop ? shop.address : 'Pin the actual store'}</small>
            </span>
            <ChevronRight size={18} />
          </button>
          <button
            type="button"
            className="tripRow"
            aria-label={loc ? 'Change delivery location' : 'Set delivery location'}
            aria-describedby="trip-home"
            onClick={() => open('location')}
          >
            <span className="tripIcon to">
              <MapPin size={19} />
            </span>
            <span id="trip-home">
              <small>Deliver to</small>
              <b>{loc ? loc.address : 'Where should we deliver?'}</b>
              <small>{loc ? loc.area : 'Pin your address to see the fee'}</small>
            </span>
            <ChevronRight size={18} />
          </button>
        </section>
        {lastSent && !live && (
          <p className="notice homeNotice" role="status">
            Request {lastSent} sent. We are finding a rider for you.{' '}
            <button type="button" className="link" onClick={() => open('requests')}>
              View my requests
            </button>
          </p>
        )}
        <div className="requestLayout">
          <form id="request-form" className="panel stack requestForm" onSubmit={submit}>
            <div>
              <h2>Your list</h2>
              <p>
                List every item and any instructions. Food is paid at the actual store receipt, plus the
                fixed delivery fee, when the rider hands it to you. Food can cost up to{' '}
                {money(state.settings.limits.food)} per booking.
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
              <h3>Items to buy {shownItems.length > 0 && <small>({shownItems.length})</small>}</h3>
              {edited && requestText.trim() && (
                <button type="button" className="link" onClick={rebuild}>
                  Rebuild list from text
                </button>
              )}
            </div>
            {shownItems.length === 0 ? (
              <p className="requestHint">
                Your items will appear here as you type. You can also add items one by one.
              </p>
            ) : (
              <div className="requestItems">
                {shownItems.map((item, index) => (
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
                          onChange={(e) => updateItem(item, 'qty', e.target.value)}
                        />
                      </label>
                      <label>
                        Item
                        <input
                          aria-label={'Item ' + (index + 1) + ' name'}
                          value={item.name}
                          placeholder="What should the rider buy?"
                          onChange={(e) => updateItem(item, 'name', e.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        className="icon removeItem"
                        aria-label={'Remove item ' + (index + 1)}
                        onClick={() => removeItem(item)}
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
                            onChange={(e) => updateItem(item, 'store', e.target.value)}
                          />
                        </label>
                        <label>
                          Brand
                          <input
                            aria-label={'Item ' + (index + 1) + ' brand'}
                            value={item.brand}
                            placeholder="Optional"
                            onChange={(e) => updateItem(item, 'brand', e.target.value)}
                          />
                        </label>
                        <label>
                          Size
                          <input
                            aria-label={'Item ' + (index + 1) + ' size'}
                            value={item.size}
                            placeholder="Optional"
                            onChange={(e) => updateItem(item, 'size', e.target.value)}
                          />
                        </label>
                        <label>
                          Flavor
                          <input
                            aria-label={'Item ' + (index + 1) + ' flavor'}
                            value={item.flavor}
                            placeholder="Optional"
                            onChange={(e) => updateItem(item, 'flavor', e.target.value)}
                          />
                        </label>
                        <label>
                          Special instructions
                          <input
                            aria-label={'Item ' + (index + 1) + ' instructions'}
                            value={item.instructions}
                            placeholder="Less sugar, no onions…"
                            onChange={(e) => updateItem(item, 'instructions', e.target.value)}
                          />
                        </label>
                        <label>
                          If unavailable, I accept
                          <input
                            aria-label={'Item ' + (index + 1) + ' alternative'}
                            value={item.alternatives}
                            placeholder="Alternative product or brand"
                            onChange={(e) => updateItem(item, 'alternatives', e.target.value)}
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
                onChange={(e) => {
                  setInstructions(e.target.value)
                  setOwnInstructions(true)
                }}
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
          </form>
          <aside className="stack requestSide">
            <section className="panel stack">
              <h2>Summary</h2>
              {loc ? (
                <div className="locationSummary stack">
                  <div>
                    <b>{loc.address}</b>
                    {loc.notes && <p>{loc.notes}</p>}
                  </div>
                  <FeeLines request={loc.estimate} total={loc.estimate.fee} totalLabel="Delivery fee" />
                </div>
              ) : (
                <p>
                  Pin where we should deliver. The fixed delivery fee comes from your service area and
                  the time of day.
                </p>
              )}
              {shop && loc && (
                <MapView
                  pins={[
                    { pin: shop.pin, label: 'Store: ' + shop.name, store: true },
                    { pin: loc.pin, label: 'Deliver: ' + loc.address },
                  ]}
                />
              )}
              {error && (
                <p role="alert" className="warning">
                  {error}
                </p>
              )}
              {!live && !closed && (
                <p className={state.availability === 'none' ? 'warning' : ''}>
                  {availabilityText[state.availability]}
                </p>
              )}
              {user?.blocked && (
                <p className="warning">
                  Your account cannot send new requests. Please contact PASA-BUY.
                </p>
              )}
              {closed && !live && <p className="warning">{closed}</p>}
              <button
                type="submit"
                form="request-form"
                className="primary submitRequest"
                disabled={busy || !!live || user?.blocked || !!closed}
              >
                {busy
                  ? 'Sending request…'
                  : live
                    ? 'You have an active request'
                    : closed
                      ? 'Closed for new requests'
                      : 'Send Shopping Request'}
              </button>
              <small className="requestAssurance">
                <ShieldCheck size={16} />
                <span>
                  The rider records the real receipt. You approve substitutions or price changes before
                  purchase. Pay cash on delivery for the actual food plus the delivery fee.
                </span>
              </small>
            </section>
            <section className="panel stack howPanel">
              <h3>How PASA-BUY works</h3>
              <ol>
                <li>You list what you want, then pin the store and your address.</li>
                <li>A rider accepts, checks your list and can chat or call you.</li>
                <li>You approve the final list and its highest price. Changes need your OK again.</li>
                <li>The rider buys everything and records the actual receipt with a photo.</li>
                <li>Pay the actual food cost plus the fixed delivery fee in cash.</li>
              </ol>
            </section>
          </aside>
        </div>
        <Support />
        <footer>
          Trento Poblacion · Personal shopping pilot &nbsp; / &nbsp; Fixed delivery areas ·{' '}
          <a href="https://github.com/faeldon/philippines-json-maps">
            Map data from NAMRIA, PSA &amp; OCHA via faeldon
          </a>
        </footer>
      </div>
      {sheet === 'store' && (
        <Modal title="Set store location" size="map" close={close}>
          <Location
            store
            current={shop}
            save={(x) => {
              setShop(x)
              open('')
            }}
          />
        </Modal>
      )}
      {sheet === 'location' && (
        <Modal title="Set delivery location" size="map" close={close}>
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
        <Modal title="My requests" size="wide" close={close}>
          <div className="stack">
            {reqError && (
              <p role="alert" className="warning">
                {reqError}
              </p>
            )}
            {live && <AlertSettings compact />}
            {requests.length === 0 ? (
              <p>You haven’t sent a shopping request yet.</p>
            ) : (
              requests.map((r) => (
                <RequestDetails
                  key={r.id}
                  request={r}
                  user={user}
                  busy={reqBusy}
                  act={act}
                  now={state.serverTime}
                  limits={state.settings.limits}
                />
              ))
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
