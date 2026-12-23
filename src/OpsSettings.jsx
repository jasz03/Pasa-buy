import React, { useEffect, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { api, money, Modal } from './ui'

const pesos = {
  type: 'number',
  step: '0.01',
  min: 0,
  max: 1000000,
  inputMode: 'decimal',
  required: true,
}
export const cents = (amount) => Math.round(Number(amount) * 100)
const labels = {
  rain: 'Rainy day',
  store: 'Extra shop',
  volume: 'Big volume',
  wait: 'Wait over 30 min',
  online: 'Online food over ₱1,000',
  remote: 'Remote / rough road',
}

function ErrorMessage({ error }) {
  return (
    error && (
      <p className="warning" role="alert">
        {error}
      </p>
    )
  )
}

export function Fees({ settings, refresh }) {
  const [original, setOriginal] = useState(settings)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [saved, setSaved] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const f = new FormData(e.currentTarget)
    const charges = {}
    for (const key of Object.keys(labels))
      charges[key] = { amount: cents(f.get(key)), enabled: f.has(key + 'Enabled') }
    const rates = original.rates.map(({ area }, i) => ({
      area,
      day: cents(f.get('day' + i)),
      night: cents(f.get('night' + i)),
    }))
    const next = {
      rates,
      charges,
      rain: f.has('raining'),
      remote: f.getAll('remoteArea'),
      share: Number(f.get('share')),
      dayStart: f.get('dayStart'),
      nightStart: f.get('nightStart'),
      limits: {
        food: cents(f.get('foodLimit')),
        unclaimed: Number(f.get('unclaimed')),
        stuck: Number(f.get('stuck')),
        storeKm: Number(f.get('storeKm')),
      },
    }
    setBusy(true)
    fail('')
    try {
      const latest = await api('state')
      if (JSON.stringify(latest.settings) !== JSON.stringify(original))
        throw new Error('Fees changed on another device. Reopen Fees and review before saving.')
      await api('settings', next, 'PUT')
      setOriginal(next)
      await refresh()
      setSaved(true)
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit} onChange={() => setSaved(false)}>
      <div className="ops-header">
        <div>
          <h2>Delivery fees</h2>
          <p>Applies to new quotes. Existing prices stay locked.</p>
        </div>
        <button className="primary" disabled={busy}>
          Save fees
        </button>
      </div>
      {saved && (
        <p className="notice" role="status">
          Fees saved.
        </p>
      )}
      <ErrorMessage error={error} />
      <fieldset className="ops-cols" disabled={busy}>
        <div className="stack">
          <section className="panel stack">
            <h3>Schedule and earnings</h3>
            <div className="ops-pair">
              <label>
                Day starts · PHT
                <input type="time" required name="dayStart" defaultValue={original.dayStart} />
              </label>
              <label>
                Night starts · PHT
                <input type="time" required name="nightStart" defaultValue={original.nightStart} />
              </label>
            </div>
            <label>
              Platform share (%)
              <input
                name="share"
                type="number"
                required
                min="0"
                max="100"
                defaultValue={original.share}
              />
            </label>
            <small>
              Riders keep the balance of delivery charges and recover their full food advance. Confirm
              the split before live use.
            </small>
          </section>
          <section className="panel stack">
            <h3>Booking limits and warnings</h3>
            <label>
              Highest food cost per booking (₱)
              <input {...pesos} min="1" name="foodLimit" defaultValue={original.limits.food / 100} />
            </label>
            <label>
              Farthest store from Trento Poblacion (km)
              <input
                name="storeKm"
                type="number"
                required
                min="1"
                max="100"
                defaultValue={original.limits.storeKm}
              />
            </label>
            <div className="ops-pair">
              <label>
                Warn when no rider after (min)
                <input
                  name="unclaimed"
                  type="number"
                  required
                  min="1"
                  max="1440"
                  defaultValue={original.limits.unclaimed}
                />
              </label>
              <label>
                Warn when no progress after (min)
                <input
                  name="stuck"
                  type="number"
                  required
                  min="1"
                  max="1440"
                  defaultValue={original.limits.stuck}
                />
              </label>
            </div>
            <small>
              New food and store limits apply to new bookings. The store distance is a straight line and
              does not limit the delivery address. Warning times apply at once.
            </small>
          </section>
          <section className="panel stack">
            <h3>Extra charges</h3>
            <label className="ops-check notice">
              <input type="checkbox" name="raining" defaultChecked={original.rain} />
              It’s raining now
            </label>
            <small>
              Check to enable a charge. Rain also needs the weather flag above. Extra shop and online
              payment fees are inactive for single-shop COD.
            </small>
            {Object.entries(labels).map(([code, label]) => (
              <div className="ops-price" key={code}>
                <label className="ops-check">
                  <input
                    type="checkbox"
                    name={code + 'Enabled'}
                    defaultChecked={original.charges[code].enabled}
                  />
                  {label}
                </label>
                <label>
                  Amount (₱)
                  <input
                    {...pesos}
                    aria-label={label + ' amount'}
                    name={code}
                    defaultValue={original.charges[code].amount / 100}
                  />
                </label>
              </div>
            ))}
          </section>
        </div>
        <section className="panel stack">
          <h3>Fixed area rates</h3>
          <small>Tick an area to apply the remote fee when enabled.</small>
          <div className="ops-rate">
            <b>Remote</b>
            <b>Day (₱)</b>
            <b>Night (₱)</b>
          </div>
          {original.rates.map((r, i) => (
            <div className="ops-rate" key={r.area}>
              <label className="ops-check">
                <input
                  name="remoteArea"
                  type="checkbox"
                  value={r.area}
                  defaultChecked={original.remote.includes(r.area)}
                />
                {r.area}
              </label>
              {['day', 'night'].map((band) => (
                <input
                  {...pesos}
                  key={band}
                  aria-label={r.area + ' ' + band}
                  name={band + i}
                  defaultValue={r[band] / 100}
                />
              ))}
            </div>
          ))}
          <button className="primary">Save all changes</button>
          {saved && <p role="status">Changes saved.</p>}
          <ErrorMessage error={error} />
        </section>
      </fieldset>
    </form>
  )
}

const categories = [
  'Meals',
  'Burgers',
  'Pizza',
  'Chicken',
  'Drinks',
  'Desserts',
  'Rice',
  'Snacks',
  'Noodles',
]
function ItemEditor({ item, menu, close, refresh }) {
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [image, setImage] = useState(item.image ?? 0)
  async function save(next) {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      const latest = (await api('state')).menu
      const index = latest.findIndex((i) => i.id === item.id)
      if (item.id && JSON.stringify(latest[index]) !== JSON.stringify(item))
        throw new Error('The item changed. Reopen the editor to review it.')
      if (!next) latest.splice(index, 1)
      else if (!item.id) latest.unshift(next)
      else latest[index] = next
      await api('menu', { items: latest }, 'PUT')
      await refresh()
      close()
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  function submit(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    const id =
      item.id ||
      Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('')
    save({
      ...f,
      id,
      price: cents(f.price),
      minutes: Number(f.minutes),
      available: !!f.available,
      image,
    })
  }
  return (
    <Modal
      title={item.id ? 'Edit item' : 'Add item'}
      close={() => {
        if (!busy) close()
      }}
    >
      <form onSubmit={submit} className="stack">
        <label>
          Item name
          <input required name="name" maxLength={100} defaultValue={item.name} />
        </label>
        <label>
          Shop name
          <input required name="shop" list="ops-shops" maxLength={100} defaultValue={item.shop} />
        </label>
        <datalist id="ops-shops">
          {[...new Set(menu.map((i) => i.shop))].map((shop) => (
            <option key={shop} value={shop} />
          ))}
        </datalist>
        <div className="ops-pair">
          <label>
            Price (₱)
            <input {...pesos} name="price" defaultValue={item.price == null ? '' : item.price / 100} />
          </label>
          <label>
            Prep time (min)
            <input
              type="number"
              required
              name="minutes"
              min="1"
              max="1440"
              defaultValue={item.minutes ?? 15}
            />
          </label>
        </div>
        <label>
          Category
          <select name="category" defaultValue={item.category}>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <div className="ops-images" aria-label="Sample photos">
          {Array.from({ length: 12 }, (_, i) => (
            <button
              type="button"
              key={i}
              aria-label={'Photo ' + (i + 1)}
              aria-pressed={i === image}
              onClick={() => setImage(i)}
            >
              <img src={'/food/' + i + '.jpg'} alt="" />
            </button>
          ))}
        </div>
        <label className="ops-check">
          <input type="checkbox" name="available" defaultChecked={item.available ?? true} />
          Available for orders
        </label>
        <ErrorMessage error={error} />
        <button className="primary" disabled={busy}>
          Save item
        </button>
        {item.id && (
          <button
            disabled={busy}
            type="button"
            className="link ops-danger"
            onClick={() => {
              if (window.confirm('Delete ' + item.name + ' from the menu?')) save(null)
            }}
          >
            Delete item
          </button>
        )}
      </form>
    </Modal>
  )
}

export function Menu({ menu, refresh }) {
  const [item, edit] = useState(null)
  const [query, search] = useState('')
  const items = menu.filter((i) =>
    (i.shop + ' ' + i.name).toLowerCase().includes(query.toLowerCase().trim())
  )
  return (
    <section className="stack">
      <div className="ops-header">
        <h2>Menu items</h2>
        <button className="primary" onClick={() => edit({})}>
          <Plus size={17} /> Add item
        </button>
      </div>
      <input
        type="search"
        aria-label="Search menu"
        placeholder="Search by dish or shop"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <div className="panel stack">
        {!items.length && <p>No matching items.</p>}
        {items.map((i) => (
          <div key={i.id} className="ops-item">
            <img src={'/food/' + i.image + '.jpg'} alt="" />
            <div>
              <b>{i.name}</b>
              <p>
                {i.shop} · {i.minutes} min
              </p>
              {!i.available && <b className="ops-danger">Sold out</b>}
            </div>
            <b>{money(i.price)}</b>
            <button aria-label={'Edit ' + i.name} className="icon" onClick={() => edit(i)}>
              <Pencil size={16} />
            </button>
          </div>
        ))}
      </div>
      {item && (
        <ItemEditor
          {...{ menu, item, refresh }}
          close={() => {
            edit(null)
            search('')
          }}
        />
      )}
    </section>
  )
}

// Admin tab: open or close the service, daily hours and the support contact.
export function Service({ service, refresh }) {
  const { closed, ...saved } = service
  const [paused, setPaused] = useState(saved.paused)
  const [hours, setHours] = useState(!!saved.opens)
  // The header can pause too. Without this, saving the form would undo that.
  useEffect(() => setPaused(saved.paused), [saved.paused])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, fail] = useState('')
  async function submit(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true)
    fail('')
    try {
      await api(
        'service',
        {
          paused,
          message: f.get('message') ?? saved.message,
          opens: hours ? f.get('opens') : null,
          closes: hours ? f.get('closes') : null,
          phone: f.get('phone'),
          messenger: f.get('messenger'),
        },
        'PUT'
      )
      await refresh()
      setDone(true)
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit} onChange={() => setDone(false)}>
      <div className="ops-header">
        <div>
          <h2>Service</h2>
          <p>Closing stops new requests. Bookings in progress continue.</p>
        </div>
        <button className="primary" disabled={busy}>
          Save service
        </button>
      </div>
      <p className={closed ? 'warning' : 'notice'} role="status">
        {closed ? 'Customers cannot send requests now: ' + closed : 'Open for new requests.'}
        {done && ' Saved.'}
      </p>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      <fieldset className="ops-cols" disabled={busy}>
        <section className="panel stack">
          <h3>Pause and opening hours</h3>
          <label className="ops-check">
            <input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} />
            Pause new requests now
          </label>
          {paused && (
            <label>
              Message to customers (optional)
              <input
                name="message"
                maxLength={200}
                defaultValue={saved.message}
                placeholder="Heavy rain. We will open again later."
              />
            </label>
          )}
          <label className="ops-check">
            <input type="checkbox" checked={hours} onChange={(e) => setHours(e.target.checked)} />
            Use daily opening hours
          </label>
          {hours ? (
            <div className="ops-pair">
              <label>
                Opens · PHT
                <input type="time" name="opens" required defaultValue={saved.opens ?? ''} />
              </label>
              <label>
                Closes · PHT
                <input type="time" name="closes" required defaultValue={saved.closes ?? ''} />
              </label>
            </div>
          ) : (
            <small>Without hours, the service is open day and night.</small>
          )}
        </section>
        <section className="panel stack">
          <h3>Support contact</h3>
          <small>Everyone who opens the app can see this, also without an account.</small>
          <label>
            Phone number
            <input type="tel" name="phone" maxLength={24} defaultValue={saved.phone} />
          </label>
          <label>
            Messenger link
            <input
              type="url"
              name="messenger"
              maxLength={200}
              defaultValue={saved.messenger}
              placeholder="https://m.me/yourpage"
            />
          </label>
        </section>
      </fieldset>
    </form>
  )
}
