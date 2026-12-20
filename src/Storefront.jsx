import React, { useEffect, useState } from 'react'
import {
  LayoutGrid,
  Hamburger,
  Pizza,
  Drumstick,
  CupSoda,
  Utensils,
  IceCreamBowl,
  Search,
  Plus,
  Minus,
  ShoppingBag,
  MapPin,
  ChevronRight,
  ChevronDown,
  X,
  Clock3,
  Store,
  SlidersHorizontal,
  ArrowRight,
  Bike,
} from 'lucide-react'
import { api, Modal, money } from './ui'
import Location from './Map'
import { match } from './match'
import { Checkout, History } from './Orders'

const categories = [
  ['All', LayoutGrid],
  ['Burgers', Hamburger],
  ['Pizza', Pizza],
  ['Chicken', Drumstick],
  ['Drinks', CupSoda],
  ['Meals', Utensils],
  ['Desserts', IceCreamBowl],
]
function Step({ item, qty, change }) {
  return (
    <div className="step">
      <button aria-label={'Remove one ' + item.name} onClick={() => change(item, -1)}>
        <Minus size={15} />
      </button>
      <b>{qty}</b>
      <button aria-label={'Add one ' + item.name} disabled={qty >= 99} onClick={() => change(item, 1)}>
        <Plus size={15} />
      </button>
    </div>
  )
}
export default function Storefront({ state, refresh, open, sheet, loc, setLoc, setAuth, setCount }) {
  const { user, menu, orders } = state
  const [cat, category] = useState('All'),
    [query, setQ] = useState(''),
    [search, commit] = useState(''),
    [sorting, sort] = useState('Recommended')
  const [cart, setCart] = useState(() => JSON.parse(sessionStorage.getItem('basket') || '{}'))
  const [selected, select] = useState(''),
    [shopFilter, filter] = useState('')
  const lines = menu.filter((i) => cart[i.id] > 0).map((i) => ({ ...i, qty: cart[i.id] }))
  const shops = [...new Set(lines.map((i) => i.shop))]
  const active = shops.includes(selected) ? selected : shops[0]
  const items = lines.filter((i) => i.shop === active)
  const count = lines.reduce((s, i) => s + i.qty, 0)
  const total = items.reduce((s, i) => s + i.qty * i.price, 0)
  const live = orders.find((o) => !['completed', 'cancelled'].includes(o.status))
  useEffect(() => {
    sessionStorage.setItem('basket', JSON.stringify(cart))
    setCount(count)
  }, [cart])
  useEffect(() => {
    if (!loc) return
    let current = true
    async function check() {
      try {
        const { estimate } = await api('locate', { ...loc.pin, area: loc.area })
        if (current) setLoc(estimate ? { ...loc, estimate } : null)
      } catch {
        /* A new server quote is always required at checkout. */
      }
    }
    check()
    const id = setInterval(check, 60000)
    return () => {
      current = false
      clearInterval(id)
    }
  }, [loc?.pin, state.settings.rain])
  function change(i, n) {
    setCart((c) => ({ ...c, [i.id]: Math.max(0, Math.min(99, (c[i.id] || 0) + n)) }))
    select(i.shop)
  }
  const result = match(search, menu)
  let list = menu.filter(
    (i) =>
      cat === 'All' ||
      (cat === 'Meals'
        ? ['Meals', 'Noodles', 'Rice', 'Snacks'].includes(i.category)
        : i.category === cat)
  )
  function sorted(rows) {
    if (sorting === 'Lowest price') return [...rows].sort((a, b) => a.price - b.price)
    if (sorting === 'Fastest prep') return [...rows].sort((a, b) => a.minutes - b.minutes)
    return rows
  }
  function grid(rows) {
    return (
      <div className="cards">
        {sorted(rows).map((i) => (
          <article key={i.id} className="product">
            <div className="photo">
              <img
                src={'/food/' + i.image + '.jpg'}
                alt={i.name}
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.src = '/mark.svg'
                }}
              />
              <div className="time">
                <Clock3 size={13} />
                {i.minutes} min
              </div>
            </div>
            <div className="productBody">
              <h3>{i.name}</h3>
              <button className="merchant" onClick={() => filter(i.shop)}>
                <Store size={15} />
                {i.shop}
              </button>
              <div className="row price">
                <strong>{money(i.price)}</strong>
                {!i.available ? (
                  <small>Sold out</small>
                ) : cart[i.id] ? (
                  <Step item={i} qty={cart[i.id]} change={change} />
                ) : (
                  <button
                    className="add"
                    aria-label={'Add ' + i.name}
                    onClick={() => change(i, i.qty || 1)}
                  >
                    <Plus size={19} strokeWidth={2.6} />
                    {i.qty > 1 && i.qty}
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    )
  }
  function checkout() {
    if (live) return open('history')
    if (!items.length) return
    if (!user) {
      setAuth(true)
      return
    }
    open(loc ? 'checkout' : 'location')
  }
  function contents() {
    return (
      <div className="cartBody stack">
        {!lines.length ? (
          <div className="empty">
            <img src="/empty.svg" alt="" />
            <h3>Your bag is empty</h3>
            <p>
              Add something delicious
              <br />
              to get started.
            </p>
          </div>
        ) : (
          <>
            {shops.length > 1 && <small>One shop per delivery. Other items stay in your bag.</small>}
            {shops.map((s) => (
              <div key={s} className="stack group">
                <button className="shop" onClick={() => select(s)}>
                  {shops.length > 1 && <span className={s === active ? 'dot picked' : 'dot'} />}
                  <Store size={16} />
                  {s}
                </button>
                {lines
                  .filter((i) => i.shop === s)
                  .map((i) => (
                    <div className="line" key={i.id}>
                      <img src={'/food/' + i.image + '.jpg'} alt="" />
                      <div>
                        <h4>{i.name}</h4>
                        <div className="row">
                          <Step item={i} qty={i.qty} change={change} />
                          <b>{i.available ? money(i.price * i.qty) : 'Sold out'}</b>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            ))}
          </>
        )}
        <button className="pinbox" onClick={() => open('location')}>
          <span>
            <MapPin size={19} />
          </span>
          <div>
            <small>Deliver to</small>
            <b>{loc?.address || 'Pin your location'}</b>
          </div>
          <ChevronRight size={18} />
        </button>
        <div className="row">
          <p>Subtotal{shops.length > 1 ? ' · ' + active : ''}</p>
          <b>{money(total)}</b>
        </div>
        <div className="row">
          <p>Delivery fee</p>
          <b>{loc ? money(loc.estimate.fee) : '—'}</b>
        </div>
        {loc && (
          <small>
            {loc.area} · {loc.estimate.band} estimate
          </small>
        )}
        <div className="row rule">
          <h3>Estimated total</h3>
          <strong>{money(total + (loc && total ? loc.estimate.fee : 0))}</strong>
        </div>
        <button
          className="primary confirm"
          onClick={checkout}
          disabled={!live && (!items.length || items.some((i) => !i.available))}
        >
          {live ? 'Track current order' : 'Checkout'} <ArrowRight size={17} />
        </button>
      </div>
    )
  }
  const close = () => open('')
  const place = () => {
    setCart((c) => Object.fromEntries(Object.entries(c).filter(([k]) => !items.some((i) => i.id === k))))
    refresh()
    open('history')
  }
  return (
    <>
      <section className="hero">
        <img src="/ride.svg" alt="" />
        <div className="intro">
          <h1>
            What are you <em>craving?</em>
          </h1>
          <p>Find food from local favorites, delivered to your door.</p>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault()
              commit(query.trim())
              category('All')
              filter('')
            }}
          >
            <Search size={21} />
            <input
              type="search"
              aria-label="Search food"
              placeholder="Try “2 burgers, 1 iced coffee”"
              value={query}
              onChange={(e) => {
                setQ(e.target.value)
                if (!e.target.value) commit('')
              }}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text')
                if (text.includes('\n')) {
                  e.preventDefault()
                  setQ(text.trim().split(/\r?\n/).join(', '))
                }
              }}
            />
            <button className="primary">Search</button>
          </form>
        </div>
      </section>
      {live && (
        <button className="row live" onClick={() => open('history')}>
          <Bike />{' '}
          {live.status === 'approval'
            ? 'Review updated food prices'
            : 'Track your order · ' + live.status}{' '}
          <ChevronRight />
        </button>
      )}
      <div className="layout">
        <section className="menu">
          <div className="categories">
            {categories.map(([key, Icon]) => (
              <button
                key={key}
                className={cat === key ? 'chosen' : ''}
                onClick={() => {
                  category(key)
                  commit('')
                  setQ('')
                  filter('')
                }}
              >
                <Icon size={17} />
                {key}
              </button>
            ))}
          </div>
          <div className="row sectiontitle">
            <h2>{shopFilter || (search ? 'Matching dishes' : 'Popular picks')}</h2>
            <label className="sort">
              <SlidersHorizontal size={16} />
              {sorting}
              <ChevronDown size={15} />
              <select aria-label="Sort food" value={sorting} onChange={(e) => sort(e.target.value)}>
                {['Recommended', 'Lowest price', 'Fastest prep'].map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
          </div>
          {search || shopFilter ? (
            <button
              className="soft clear"
              onClick={() => {
                commit('')
                setQ('')
                filter('')
              }}
            >
              {shopFilter ? 'Show all shops' : search}
              <X size={15} />
            </button>
          ) : null}
          {shopFilter ? (
            grid(menu.filter((i) => i.shop === shopFilter))
          ) : search ? (
            <div className="stack">
              {result.missing.length > 0 && (
                <p className="warning">
                  No available matches for {result.missing.join(', ')}. Try a different name or quantity.
                </p>
              )}
              {result.groups.map((g) => (
                <div className="stack" key={g.shop}>
                  <div className="row">
                    <h3>{g.shop}</h3>
                    <small>
                      {g.coverage} of {result.count} requests matched
                    </small>
                  </div>
                  {grid(g.items)}
                </div>
              ))}
            </div>
          ) : (
            grid(list)
          )}
          {!search && !shopFilter && !list.length && <p>No dishes in this category yet.</p>}
        </section>
        <aside className="bag">
          <div className="bagtitle">
            <ShoppingBag size={21} />
            <h2>My order</h2>
            <b>{count}</b>
          </div>
          {contents()}
        </aside>
      </div>
      <footer>
        Trento Poblacion · Sample menu &nbsp; / &nbsp; Pilot delivery areas ·{' '}
        <a href="https://github.com/faeldon/philippines-json-maps">
          Map data from NAMRIA, PSA &amp; OCHA via faeldon
        </a>
      </footer>
      {count > 0 && (
        <button className="primary stickycart" onClick={() => open('cart')}>
          <ShoppingBag size={18} />
          View order ({count}) <ArrowRight size={18} />
        </button>
      )}
      {sheet === 'cart' && (
        <Modal title={'My order (' + count + ')'} close={close}>
          {contents()}
        </Modal>
      )}
      {sheet === 'location' && (
        <Modal title="Set delivery location" wide close={close}>
          <Location
            current={loc}
            previous={orders.find((o) => o.status === 'completed')}
            save={(x) => {
              setLoc(x)
              open(count ? 'cart' : '')
            }}
          />
        </Modal>
      )}
      {sheet === 'checkout' && user && (
        <Modal title="Review order" close={close}>
          <Checkout {...{ state, items, loc }} done={place} />
        </Modal>
      )}
      {sheet === 'history' && (
        <Modal title="My orders" close={close}>
          <History {...{ state, refresh }} />
        </Modal>
      )}
    </>
  )
}
