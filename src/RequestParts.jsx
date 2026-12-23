import React, { useEffect, useRef, useState } from 'react'
import { Camera, Check, Minus, Plus, Trash2 } from 'lucide-react'
import { api, money, stamp } from './ui'
import { forget, poll, send } from './net'
import { PhotoStrip } from './MenuPhotos'
import { askedItems } from '../shared/requests'

export const statusText = {
  open: 'Finding a rider',
  claimed: 'Rider reviewing your list',
  approval: 'Your approval is needed',
  confirmed: 'List agreed · Rider is buying',
  purchased: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'Cancelled',
  failed: 'Delivery failed',
}

export function Steps({ status }) {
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

// Optional details of one item: field, label, spoken label and hint.
const itemDetails = [
  ['store', 'Preferred store or restaurant', 'preferred store', 'Optional'],
  ['brand', 'Brand', 'brand', 'Optional'],
  ['size', 'Size', 'size', 'Optional'],
  ['flavor', 'Flavor', 'flavor', 'Optional'],
  ['instructions', 'Special instructions', 'instructions', 'Less sugar, no onions…'],
  ['alternatives', 'If unavailable, I accept', 'alternative', 'Alternative product or brand'],
]

export function ItemRow({ item, number, update, remove, fields = itemDetails }) {
  const qty = Number(item.qty) || 1
  const label = 'Item ' + number + ' '
  const details = fields.map(([field]) => item[field]).filter(Boolean)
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
        <summary>
          {details.length
            ? details.join(' · ')
            : fields === itemDetails
              ? 'Add brand, size or instructions'
              : 'Add a note'}
        </summary>
        <div className="itemDetails">
          {fields.map(([field, text, spoken, hint]) => (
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

export function ItemsList({ items }) {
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
              {item.note && <small>{item.note}</small>}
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

// A priced list: the rider's proposal, the agreed list or the actual purchase.
export function PricedList({ list, request, foodLabel }) {
  const original = askedItems(request)
  const byCustomer = (item) =>
    request.wanted?.items.some((x) => x.from == null && x.name.toLowerCase() === item.name.toLowerCase())
  return (
    <div className="breakdown stack">
      {list.items.map((item, i) => {
        const asked = original[item.from]
        return (
          <div className="row" key={i}>
            <span>
              {item.qty} × {item.name} <small>· {money(item.price)} each</small>
              {item.from == null && <small> · Added by {byCustomer(item) ? 'customer' : 'rider'}</small>}
              {asked && (asked.name !== item.name || asked.qty !== item.qty) && (
                <small>
                  {' '}
                  · You asked for {asked.qty} × {asked.name}
                </small>
              )}
              {item.note && <small> · {item.note}</small>}
            </span>
            <b>{money(item.price * item.qty)}</b>
          </div>
        )
      })}
      {list.missing?.length > 0 && <p className="warning">Not included: {list.missing.join(', ')}</p>}
      {list.note && <p>Rider’s note: {list.note}</p>}
      <div className="row rule">
        <span>{foodLabel}</span>
        <b>{money(list.food)}</b>
      </div>
    </div>
  )
}

export function FeeLines({ request: r, extras = r.extras, total, totalLabel }) {
  return (
    <div className="breakdown stack">
      <div className="row">
        <span>
          {r.area} delivery · {r.band}
        </span>
        <b>{money(r.base)}</b>
      </div>
      {extras.map((extra) => (
        <div className="row" key={extra.code}>
          <span>{extra.label}</span>
          <b>{money(extra.amount)}</b>
        </div>
      ))}
      <div className="row rule">
        <strong>{totalLabel}</strong>
        <strong>{money(total)}</strong>
      </div>
      {r.status === 'completed' && (
        <div className="row">
          <span>Cash {money(r.cash)}</span>
          <span>Change {money(r.change)}</span>
        </div>
      )}
    </div>
  )
}

export function Receipt({ request: r }) {
  return (
    <div className="stack">
      <small>
        Receipt {r.purchase.receipt} · {stamp(r.purchase.at)}
      </small>
      {r.purchase.photo === false && <small>No photo of the receipt.</small>}
      {!r.erasedAt && r.purchase.photo !== false && (
        <a href={'/api/requests/' + r.id + '/receipt'} target="_blank" rel="noreferrer">
          <img
            className="receiptPhoto"
            src={'/api/requests/' + r.id + '/receipt'}
            alt={'Receipt photo for ' + r.reference}
            loading="lazy"
          />
        </a>
      )}
    </div>
  )
}

// A file button that says when a photo was chosen.
export function PhotoField({ label, required }) {
  const [added, setAdded] = useState(false)
  return (
    <label className="soft photoField">
      {added ? <Check size={20} /> : <Camera size={20} />}
      <span>
        {label}
        {added && <small>Photo added. Tap to change it.</small>}
      </span>
      <input
        name="photo"
        type="file"
        accept="image/*"
        required={required}
        onChange={(e) => setAdded(e.target.files.length > 0)}
      />
    </label>
  )
}

// One tap sends these.
const quickReplies = {
  rider: ['I am at the store.', 'I am on my way.', 'I am outside.', 'Please check the list.'],
  customer: ['Okay.', 'Please wait a moment.', 'Please call me.', 'I am coming out.'],
}

const finished = (r) => ['completed', 'cancelled', 'failed'].includes(r.status)

export function Chat({ request: r, user, children }) {
  const [messages, setMessages] = useState([]),
    [body, setBody] = useState(''),
    [error, fail] = useState(''),
    [busy, setBusy] = useState(false)
  const path = 'requests/' + r.id + '/messages'
  const load = () =>
    api(path)
      .then((x) => setMessages(x.messages))
      .catch((e) => fail(e.message))
  const closed = finished(r)
  useEffect(() => {
    if (!closed) return poll(load, 5000)
    load()
  }, [r.id, closed])
  const log = useRef(null)
  const newest = messages.at(-1)?.id
  useEffect(() => {
    log.current.scrollTop = log.current.scrollHeight
  }, [newest])
  // Read only when the messages are really on screen, not when the page merely loaded them.
  useEffect(() => {
    if (!r.unread || !newest) return
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || document.hidden) return
      watcher.disconnect()
      api('requests/' + r.id + '/read', { lastId: newest }).then(
        () => dispatchEvent(new Event('refresh')),
        () => {}
      )
    })
    watcher.observe(log.current)
    return () => watcher.disconnect()
  }, [r.id, r.unread, newest])
  async function say(text) {
    if (busy || !text.trim()) return
    setBusy(true)
    fail('')
    try {
      await send(path, { body: text })
      if (text === body) setBody('')
      await load()
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="chat stack" id={'chat-' + r.id} aria-label={'Chat for ' + r.reference}>
      <h3>Private chat</h3>
      <div className="chatLog" role="log" ref={log}>
        {!messages.length && <small>No messages yet.</small>}
        {messages.map((m) => (
          <div className="message" key={m.id} data-mine={m.role === user.role}>
            <small>
              {m.name} · {m.role} · {stamp(m.at)}
            </small>
            {m.photo ? <PhotoStrip request={r} ids={[m.id]} /> : m.body}
          </div>
        ))}
      </div>
      {r.chatClosed && <small>This chat is closed.</small>}
      {!closed && children}
      {!closed && quickReplies[user.role] && (
        <div className="quickReplies">
          {quickReplies[user.role].map((text) => (
            <button key={text} type="button" className="soft" disabled={busy} onClick={() => say(text)}>
              {text}
            </button>
          ))}
        </div>
      )}
      {r.status !== 'cancelled' && !r.chatClosed && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            say(body)
          }}
        >
          <input
            aria-label="Message"
            maxLength={1000}
            value={body}
            onChange={(e) => {
              // Edited text is a new message.
              forget(path)
              setBody(e.target.value)
            }}
            placeholder="Write a message"
          />
          <button className="soft" disabled={busy || !body.trim()}>
            Send
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </section>
  )
}

// Mounts its children only when opened, so closed chats are not polled.
export function LazyDetails({ summary, children, ...props }) {
  const [open, setOpen] = useState(false)
  return (
    <details {...props} onToggle={(e) => e.target === e.currentTarget && setOpen(e.currentTarget.open)}>
      <summary>{summary}</summary>
      {open && children}
    </details>
  )
}
