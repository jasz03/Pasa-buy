import React, { useEffect, useRef, useSyncExternalStore } from 'react'
import { X } from 'lucide-react'
import { isRetrying, onRetrying } from './net'
export const money = (n) =>
  (n < 0 ? '−₱' : '₱') +
  Math.abs(n / 100).toLocaleString('en-PH', {
    minimumFractionDigits: n % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  })
export const stamp = (t) =>
  new Date(t).toLocaleString('en-PH', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
export { api } from './net'

export function Unread({ count }) {
  return count ? (
    <b className="unread" role="img" aria-label={'Unread messages: ' + count}>
      {count}
    </b>
  ) : null
}

export function WeakSignal() {
  return useSyncExternalStore(onRetrying, isRetrying) ? (
    <p className="weakSignal" role="status">
      Weak signal. Sending again…
    </p>
  ) : null
}
export function Modal({ title, close, children, size = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className={size}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <WeakSignal />
      <div className="dialog-content">
        <div className="row modalhead">
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Breakdown({ order: o }) {
  return (
    <div className="breakdown stack">
      {o.items.map((i) => (
        <div key={i.id} className="row">
          <span>
            {i.qty} × {i.name} <small>· {money(i.price)} each</small>
          </span>
          <b>{money(i.price * i.qty)}</b>
        </div>
      ))}
      <div className="row rule">
        <span>Food subtotal</span>
        <b>{money(o.food)}</b>
      </div>
      <div className="row">
        <span>
          {o.area} delivery · {o.band}
        </span>
        <b>{money(o.base)}</b>
      </div>
      {o.extras.map((x) => (
        <div key={x.code} className="row">
          <span>{x.label}</span>
          <b>{money(x.amount)}</b>
        </div>
      ))}
      <div className="row rule">
        <strong>Total · Cash on delivery</strong>
        <strong>{money(o.total)}</strong>
      </div>
      {o.status === 'completed' && (
        <div className="row">
          <span>Cash {money(o.cash)}</span>
          <span>Change {money(o.change)}</span>
        </div>
      )}
    </div>
  )
}
