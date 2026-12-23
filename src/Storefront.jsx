import React, { useEffect, useState } from 'react'
import {
  Banknote,
  Bike,
  ChevronRight,
  CloudOff,
  ListChecks,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
} from 'lucide-react'
import { api, Modal, money, useWide } from './ui'
import Location, { MapView } from './Map'
import { FeeLines, statusText, Steps } from './RequestParts'
import Requests, { isActive } from './Requests'
import { Support } from './Support'
import { blankItem, mergeItems, parseRequestText } from '../shared/requests'
import { minutesInStep } from '../shared/attention'
import { notSent, poll, readDraft, saveDraft, send } from './net'

const availabilityText = {
  free: 'A rider is available now.',
  busy: 'All riders are on a trip, so this may take longer.',
  none: 'No rider is online now, so this may take longer. You can still send your request.',
}

const howItWorks = [
  [ListChecks, 'Write your list. You do not need to know prices.'],
  [MessageCircle, 'A rider accepts and checks the list with you.'],
  [ShoppingBag, 'You approve the final list and its highest price. Then the rider buys.'],
  [Banknote, 'Pay the actual food cost plus the delivery fee in cash.'],
]

// Optional details of one item: field, label, spoken label and hint.
const itemDetails = [
  ['store', 'Preferred store or restaurant', 'preferred store', 'Optional'],
  ['brand', 'Brand', 'brand', 'Optional'],
  ['size', 'Size', 'size', 'Optional'],
  ['flavor', 'Flavor', 'flavor', 'Optional'],
  ['instructions', 'Special instructions', 'instructions', 'Less sugar, no onions…'],
  ['alternatives', 'If unavailable, I accept', 'alternative', 'Alternative product or brand'],
]

function ItemRow({ item, number, update, remove }) {
  const qty = Number(item.qty) || 1
  const label = 'Item ' + number + ' '
  const details = itemDetails.map(([field]) => item[field]).filter(Boolean)
  return (
    <div className="itemRow">
      <input
        aria-label={label + 'name'}
        className="itemName"
        value={item.name}
        placeholder="What should the rider buy?"
        onChange={(e) => update(item, 'name', e.target.value)}
      />
      <div className="stepper">
        {qty > 1 ? (
          <button
            type="button"
            aria-label={'Fewer of item ' + number}
            onClick={() => update(item, 'qty', String(qty - 1))}
          >
            <Minus size={17} />
          </button>
        ) : (
          <button type="button" aria-label={'Remove item ' + number} onClick={() => remove(item)}>
            <Trash2 size={17} />
          </button>
        )}
        <input
          aria-label={label + 'quantity'}
          type="number"
          min="1"
          max="99"
          value={item.qty}
          onChange={(e) => update(item, 'qty', e.target.value)}
        />
        <button
          type="button"
          aria-label={'More of item ' + number}
          disabled={qty >= 99}
          onClick={() => update(item, 'qty', String(qty + 1))}
        >
          <Plus size={17} />
        </button>
      </div>
      <details>
        <summary>{details.length ? details.join(' · ') : 'Add brand, size or instructions'}</summary>
        <div className="itemDetails">
          {itemDetails.map(([field, text, spoken, hint]) => (
            <label key={field}>
              {text}
              <input
                aria-label={label + spoken}
                value={item[field]}
                placeholder={hint}
                onChange={(e) => update(item, field, e.target.value)}
              />
            </label>
          ))}
        </div>
      </details>
    </div>
  )
}

function LineButton({ icon: Icon, tone, label, title, detail, empty, name, onClick }) {
  return (
    <button
      type="button"
      className="lineRow"
      aria-label={name}
      aria-description={title}
      onClick={onClick}
    >
      <Icon size={22} className={tone} />
      <span>
        <small>{label}</small>
        <b className={empty ? 'todo' : ''}>{title}</b>
        {detail && <small>{detail}</small>}
      </span>
      <ChevronRight size={18} />
    </button>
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
  const wide = useWide()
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

  const missing = !shop
    ? ['Choose the store', () => open('store')]
    : !loc
      ? ['Set your address', () => open('location')]
      : !rows.length
        ? ['Write your list', writeList]
        : null
  function writeList() {
    if (wide) document.getElementById('list-text').focus()
    else open('list')
  }

  async function submit() {
    if (busy) return
    fail('')
    if (!user) return setAuth(true)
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

  const listForm = (
    <div className="stack listForm">
      <label>
        Your shopping request
        <textarea
          id="list-text"
          rows="5"
          value={requestText}
          onChange={(e) => syncFromText(e.target.value)}
          placeholder={'2 chicken burgers\n1 large fries\n3 iced coffees, less sugar'}
        />
      </label>
      <div>
        <div className="row">
          <h2>The rider will buy</h2>
          {edited && requestText.trim() && (
            <button type="button" className="link" onClick={rebuild}>
              Rebuild list from text
            </button>
          )}
        </div>
        {shownItems.length ? (
          <div className="items">
            {shownItems.map((item, i) => (
              <ItemRow key={i} item={item} number={i + 1} update={updateItem} remove={removeItem} />
            ))}
          </div>
        ) : (
          <p>Your items appear here as you type.</p>
        )}
        <button type="button" className="link" onClick={addItem}>
          <Plus size={18} /> Add another item
        </button>
      </div>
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
      <small>Food can cost up to {money(state.settings.limits.food)} per booking.</small>
    </div>
  )

  const [label, run, off] = live
    ? ['Track your request', () => open('requests')]
    : closed
      ? ['Closed for new requests', null, true]
      : user?.blocked
        ? ['Send request', null, true]
        : (missing ?? [
            busy ? 'Sending request…' : error === notSent ? 'Try again' : 'Send request',
            submit,
          ])

  if (sheet === 'requests')
    return <Requests {...{ state, act }} busy={reqBusy} error={reqError} home={close} />
  return (
    <div className="home">
      <div className="homeMain">
        <div className="homeBody stack">
          <h1>What should we buy for you?</h1>
          {live && (
            <button className="live" data-status={live.status} onClick={() => open('requests')}>
              <Bike />
              <span>
                <b>
                  {live.status === 'open' &&
                  minutesInStep(live, state.serverTime) >= state.settings.limits.unclaimed
                    ? 'No rider yet'
                    : statusText[live.status]}
                </b>
                <small>{live.reference}</small>
                <Steps status={live.status} />
              </span>
              <ChevronRight size={18} />
            </button>
          )}
          {lastSent && !live && (
            <p className="notice" role="status">
              Request {lastSent} sent. We are finding a rider for you.
            </p>
          )}
          {closed && (
            <p className="warning" role="status">
              {closed}
              {!live && ' You can still prepare your list.'}
            </p>
          )}
          {user?.blocked && (
            <p className="warning">Your account cannot send new requests. Please contact PASA-BUY.</p>
          )}
          <div className="lines">
            <LineButton
              icon={Store}
              name={shop ? 'Change store' : 'Set store location'}
              label="Buy from"
              title={shop ? shop.name : 'Choose the store'}
              detail={shop?.address}
              empty={!shop}
              onClick={() => open('store')}
            />
            <LineButton
              icon={MapPin}
              tone="toPin"
              name={loc ? 'Change delivery location' : 'Set delivery location'}
              label="Deliver to"
              title={loc ? loc.address : 'Set your address'}
              detail={loc && [loc.area, loc.notes].filter(Boolean).join(' · ')}
              empty={!loc}
              onClick={() => open('location')}
            />
            <LineButton
              icon={ListChecks}
              name={rows.length ? 'Change your list' : 'Write your list'}
              label="Your list"
              title={
                rows.length
                  ? rows.length + (rows.length === 1 ? ' item' : ' items')
                  : 'Write what you want'
              }
              detail={rows.map((x) => x.qty + ' ' + x.name).join(', ')}
              empty={!rows.length}
              onClick={writeList}
            />
          </div>
          {shop && loc && (
            <button type="button" className="link" onClick={() => open('pins')}>
              See both pins on the map
            </button>
          )}
          {loc?.estimate.extras.length > 0 && (
            <FeeLines request={loc.estimate} total={loc.estimate.fee} totalLabel="Delivery fee" />
          )}
          {!live && !closed && (
            <p className={state.availability === 'none' ? 'fact late' : 'fact'}>
              <Bike size={20} /> {availabilityText[state.availability]}
            </p>
          )}
          <p className="fact">
            <ShieldCheck size={20} />
            You approve the final list and its highest price before the rider buys. Pay cash on delivery.
          </p>
          {!requests.length && missing && (
            <section className="stack">
              <h2>How it works</h2>
              {howItWorks.map(([Icon, text]) => (
                <p className="fact" key={text}>
                  <Icon size={20} /> {text}
                </p>
              ))}
            </section>
          )}
          <Support />
          <footer>
            Trento Poblacion pilot ·{' '}
            <a href="https://github.com/faeldon/philippines-json-maps">
              Map data from NAMRIA, PSA &amp; OCHA via faeldon
            </a>
          </footer>
        </div>
        <div className="stickyBar">
          {error && (
            <p role="alert" className="warning">
              {error}
              {error === notSent && (
                <span className="kept">
                  <CloudOff size={16} /> Your list is saved on this device.
                </span>
              )}
            </p>
          )}
          <div className="sendBar">
            {!live && (
              <div className="feeNow" aria-live="polite">
                <small>Delivery fee</small>
                <b>{loc ? money(loc.estimate.fee) : '—'}</b>
                {loc && <small>{loc.estimate.band} rate</small>}
              </div>
            )}
            <button type="button" className="primary" disabled={busy || off} onClick={run}>
              {label}
            </button>
          </div>
        </div>
      </div>
      {wide && (
        <section className="homeList" aria-label="Your list">
          {listForm}
        </section>
      )}
      {!wide && sheet === 'list' && (
        <Modal title="Your list" size="screen" close={close}>
          {listForm}
          <div className="stickyBar">
            <button type="button" className="primary" onClick={close}>
              Done
            </button>
          </div>
        </Modal>
      )}
      {sheet === 'store' && (
        <Modal title="Buy from" size="map screen" close={close}>
          <Location
            storeKm={state.settings.limits.storeKm}
            current={shop}
            save={(x) => {
              setShop(x)
              open('')
            }}
          />
        </Modal>
      )}
      {sheet === 'location' && (
        <Modal title="Deliver to" size="map screen" close={close}>
          <Location
            current={loc}
            previous={previous}
            phone={user && { value: phone, set: setPhone }}
            save={(x) => {
              setLoc(x)
              open('')
            }}
          />
        </Modal>
      )}
      {sheet === 'pins' && shop && loc && (
        <Modal title="Store and delivery pins" size="map screen" close={close}>
          <MapView
            pins={[
              { pin: shop.pin, label: 'Store: ' + shop.name, store: true },
              { pin: loc.pin, label: 'Deliver: ' + loc.address },
            ]}
          />
        </Modal>
      )}
    </div>
  )
}
