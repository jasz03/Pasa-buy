import React, { useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCw } from 'lucide-react'
import { Modal, money } from './ui'
import { ItemRow } from './RequestParts'
import { askedItems } from '../shared/requests'

const address = (r, id) => '/api/requests/' + r.id + '/photos/' + id

// Weak signal often stops a picture halfway, so it can be loaded again.
function Photo({ request, id, ...props }) {
  const [tries, setTries] = useState(0)
  const [failed, setFailed] = useState(false)
  if (failed)
    return (
      <span
        role="button"
        tabIndex={0}
        className="photoFailed"
        onClick={(e) => {
          e.stopPropagation()
          setFailed(false)
          setTries(tries + 1)
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.click()}
      >
        <RotateCw size={18} /> Load photo again
      </span>
    )
  return (
    <img
      src={address(request, id) + (tries ? '?try=' + tries : '')}
      onError={() => setFailed(true)}
      {...props}
    />
  )
}

// Fills the screen. Scroll to move, use the buttons, a double tap or two fingers to zoom.
function Viewer({ request, ids, first, close }) {
  const [at, setAt] = useState(first)
  const [zoom, setZoom] = useState(1)
  const box = useRef(null)
  const before = useRef(1)
  // Keeps the same part of the menu in the middle.
  useLayoutEffect(() => {
    const el = box.current
    const change = zoom / before.current
    before.current = zoom
    el.scrollLeft = (el.scrollLeft + el.clientWidth / 2) * change - el.clientWidth / 2
    el.scrollTop = (el.scrollTop + el.clientHeight / 2) * change - el.clientHeight / 2
  }, [zoom])
  const show = (next) => {
    setAt(next)
    setZoom(1)
  }
  return (
    <Modal
      title={ids.length > 1 ? 'Menu photo ' + (at + 1) + ' of ' + ids.length : 'Menu photo'}
      size="wide screen"
      close={close}
    >
      <div className="photoViewer">
        <div
          className="photoBox"
          ref={box}
          tabIndex={0}
          onDoubleClick={() => setZoom(zoom > 1 ? 1 : 2.5)}
        >
          <Photo
            key={ids[at]}
            request={request}
            id={ids[at]}
            alt={'Menu photo ' + (at + 1)}
            style={{ width: zoom * 100 + '%' }}
          />
        </div>
        <div className="photoTools">
          {ids.length > 1 && (
            <button
              type="button"
              className="soft"
              aria-label="Previous photo"
              disabled={!at}
              onClick={() => show(at - 1)}
            >
              <ChevronLeft size={22} />
            </button>
          )}
          <button
            type="button"
            className="soft"
            aria-label="Zoom out"
            disabled={zoom <= 1}
            onClick={() => setZoom(Math.max(1, zoom - 0.75))}
          >
            <Minus size={22} />
          </button>
          <button
            type="button"
            className="soft"
            aria-label="Zoom in"
            disabled={zoom >= 4}
            onClick={() => setZoom(Math.min(4, zoom + 0.75))}
          >
            <Plus size={22} />
          </button>
          {ids.length > 1 && (
            <button
              type="button"
              className="soft"
              aria-label="Next photo"
              disabled={at === ids.length - 1}
              onClick={() => show(at + 1)}
            >
              <ChevronRight size={22} />
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

export function PhotoStrip({ request, ids }) {
  const [open, setOpen] = useState(null)
  if (!ids?.length) return null
  return (
    <>
      <div className="photoStrip" role="group" aria-label="Menu photos">
        {ids.map((id, i) => (
          <button
            key={id}
            type="button"
            aria-label={'Open menu photo ' + (i + 1) + ' of ' + ids.length}
            onClick={() => setOpen(i)}
          >
            <Photo request={request} id={id} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      {open !== null && <Viewer request={request} ids={ids} first={open} close={() => setOpen(null)} />}
    </>
  )
}

const noteField = [['note', 'Brand, size or other note', 'note', 'Large, no onions…']]
const copyOf = (r) => {
  const list = r.proposal ?? r.agreed ?? r.wanted
  if (list) return list.items.map(({ name, qty, note, from }) => ({ name, qty, note, from }))
  return askedItems(r).map(({ name, qty }, from) => ({ name, qty, note: '', from }))
}

// The customer changes a copy of the list. The original request stays as it was sent.
export function ChangeList({ request: r, act, busy, error, close }) {
  // The list this copy started from: the server refuses it when the rider sent a newer one.
  const [listId] = useState((r.proposal ?? r.agreed)?.id ?? null)
  const [start] = useState(() => copyOf(r))
  const [rows, setRows] = useState(start)
  const [sent, setSent] = useState(false)
  const items = rows
    .filter((x) => x.name.trim())
    .map((x) => ({ ...x, name: x.name.trim(), qty: Number(x.qty) || 1 }))
  const changed = JSON.stringify(items) !== JSON.stringify(start)
  return (
    <Modal title="Change my list" size="wide screen" close={close}>
      <form
        className="stack changeList"
        onSubmit={async (e) => {
          e.preventDefault()
          setSent(true)
          if (await act('change-list', { items, listId })) close()
        }}
      >
        {r.status === 'confirmed' && (
          <p className="warning">
            Your rider may be buying now. They check first. If they already paid, your agreed list stays.
          </p>
        )}
        <PhotoStrip request={r} ids={r.menuPhotos} />
        <div className="items">
          {rows.map((row, i) => (
            <ItemRow
              key={i}
              item={row}
              number={i + 1}
              fields={noteField}
              update={(item, field, value) =>
                setRows(rows.map((x) => (x === item ? { ...x, [field]: value } : x)))
              }
              remove={(item) => setRows(rows.filter((x) => x !== item))}
            />
          ))}
        </div>
        <button
          type="button"
          className="link"
          onClick={() => setRows([...rows, { name: '', qty: 1, note: '', from: null }])}
        >
          <Plus size={18} /> Add another item
        </button>
        <small>
          The rider checks what is available and sends you the prices. Nothing new is bought until you
          agree.
          {r.foodLimit && ' Food can cost up to ' + money(r.foodLimit) + ' per booking.'}
        </small>
        <div className="stickyBar stack">
          {sent && error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy || !changed || !items.length}>
            {busy ? 'Sending…' : sent && error ? 'Try again' : 'Send to rider'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
