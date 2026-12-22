import React, { useEffect, useState } from 'react'
import { api, money, stamp } from './ui'
import { forget, poll, send } from './net'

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
export function PricedList({ list, original, foodLabel }) {
  return (
    <div className="breakdown stack">
      {list.items.map((item, i) => {
        const asked = original[item.from]
        return (
          <div className="row" key={i}>
            <span>
              {item.qty} × {item.name} <small>· {money(item.price)} each</small>
              {!asked && <small> · Added by rider</small>}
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
      <a href={'/api/requests/' + r.id + '/receipt'} target="_blank" rel="noreferrer">
        <img
          className="receiptPhoto"
          src={'/api/requests/' + r.id + '/receipt'}
          alt={'Receipt photo for ' + r.reference}
          loading="lazy"
        />
      </a>
    </div>
  )
}

export function Chat({ request: r, user }) {
  const [messages, setMessages] = useState([]),
    [body, setBody] = useState(''),
    [error, fail] = useState(''),
    [busy, setBusy] = useState(false)
  const path = 'requests/' + r.id + '/messages'
  const load = () =>
    api(path)
      .then((x) => setMessages(x.messages))
      .catch((e) => fail(e.message))
  const closed = ['completed', 'cancelled', 'failed'].includes(r.status)
  useEffect(() => {
    if (!closed) return poll(load, 5000)
    load()
  }, [r.id, closed])
  async function submit(e) {
    e.preventDefault()
    if (busy || !body.trim()) return
    setBusy(true)
    fail('')
    try {
      await send(path, { body })
      setBody('')
      await load()
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="chat stack" aria-label={'Chat for ' + r.reference}>
      <h3>Private chat</h3>
      <div className="chatLog" role="log">
        {!messages.length && <small>No messages yet.</small>}
        {messages.map((m) => (
          <p key={m.id} data-mine={m.role === user.role}>
            <small>
              {m.name} · {m.role} · {stamp(m.at)}
            </small>
            {m.body}
          </p>
        ))}
      </div>
      {r.chatClosed && <small>This chat is closed.</small>}
      {r.status !== 'cancelled' && !r.chatClosed && (
        <form className="row" onSubmit={submit}>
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
