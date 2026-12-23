import React, { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Banknote,
  BellRing,
  History as Clock,
  House,
  ListChecks,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Store,
  UserRound,
  Wallet,
} from 'lucide-react'
import { api, Modal, money, Skeleton, stamp, Unread } from './ui'
import { AlertSettings } from './Alerts'
import { CancelAsk, FailForm } from './Incidents'
import { closed as orderClosed, History, Queue } from './OpsOrders'
import {
  asOrder,
  BuyForm,
  closed,
  CollectForm,
  ListForm,
  PastRequests,
  ReasonButton,
  Problem,
  receiptJpeg,
  useAction,
} from './OpsRequests'
import { moneyVersion, RiderAccount, useRemittances } from './Remittance'
import { Chat, FeeLines, ItemsList, PricedList, Receipt } from './RequestParts'
import { RiderNavigation, trackable } from './Tracking'
import { MenuSender, useMenuPhotos } from './MenuSender'
import { PhotoStrip } from './MenuPhotos'
import { minutesInStep, waitText } from '../shared/attention'
import { balance, earned } from '../shared/earnings'

// Every screen starts at its top.
function useTop(screen) {
  // New browsers return a promise here, which must not become the effect's cleanup.
  useEffect(() => {
    scrollTo(0, 0)
  }, [screen])
}

function Duty({ until, travelling, refresh }) {
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  async function change(online) {
    setBusy(true)
    fail('')
    try {
      await api('online', { online }, 'PUT')
      await refresh()
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="stack" aria-label="Your status">
      <div className="row">
        <div>
          <h1 className={until ? 'online' : undefined}>
            {until ? 'You are online' : 'You are offline'}
          </h1>
          <p>
            {until ? 'Until ' + stamp(until) : 'Go online to see new requests and get alerts for them.'}
          </p>
        </div>
        {(until || travelling) && (
          <button className="soft" disabled={busy} onClick={() => change(!until)}>
            {until ? 'Go offline' : 'Go online'}
          </button>
        )}
      </div>
      <Problem text={error} />
      {!until && !travelling && (
        <div className="riderAction">
          <button className="primary" disabled={busy} onClick={() => change(true)}>
            Go online
          </button>
        </div>
      )}
    </section>
  )
}

function OriginalRequest({ request: r }) {
  return (
    <div className="stack">
      {r.request.text && <pre className="originalRequest">{r.request.text}</pre>}
      <ItemsList items={r.request.items} />
      {r.request.instructions && <p className="notice">{r.request.instructions}</p>}
    </div>
  )
}

function Priced({ request: r }) {
  const list = r.proposal ?? r.purchase ?? r.agreed
  return (
    <>
      <PricedList list={list} request={r} foodLabel={r.purchase ? 'Food paid' : 'Food, up to'} />
      <FeeLines
        request={r}
        extras={(r.proposal ?? r).extras}
        total={r.total ?? list.total}
        totalLabel={r.purchase ? 'Collect in cash' : 'Estimated total'}
      />
      <small>
        You keep {money(r.riderPay)} · You remit {money(r.platform)}
      </small>
    </>
  )
}

const Back = ({ onClick, children }) => (
  <div className="row riderBack">
    <button type="button" className="link" onClick={onClick}>
      <ArrowLeft size={20} /> Home
    </button>
    <small>{children}</small>
  </div>
)

function Offer({ request: r, refresh, now, limit, leave }) {
  const { act, busy, error, again } = useAction(r, refresh, (action) => action === 'reject' && leave())
  const waited = minutesInStep(r, now)
  const { items } = r.wanted ?? r.request
  useTop(r.id)
  return (
    <div className="stack riderTask">
      <Back onClick={leave}>{waited ? waitText(waited) + ' ago' : 'Just now'}</Back>
      <h1 className="plain">
        You keep <strong className="riderAmount">{money(r.riderPay)}</strong>
        <small>
          Delivery fee {money(r.fee)} · you remit {money(r.platform)}
        </small>
      </h1>
      <div className="lines">
        {r.store && (
          <div className="lineRow">
            <Store size={22} />
            <span>
              <small>Buy from</small>
              <b>{r.store.name}</b>
              {r.store.address && <small>{r.store.address}</small>}
            </span>
            <a
              className="soft"
              aria-label="See the store on Google Maps"
              href={
                'https://www.google.com/maps/dir/?api=1&destination=' +
                r.store.pin.lat +
                ',' +
                r.store.pin.lng
              }
              target="_blank"
              rel="noreferrer"
            >
              <Navigation size={20} />
            </a>
          </div>
        )}
        <div className="lineRow">
          <MapPin size={22} className="toPin" />
          <span>
            <small>Deliver to</small>
            <b>{r.area}</b>
          </span>
        </div>
        {limit && (
          <div className="lineRow">
            <Banknote size={22} />
            <span>
              <small>Food you may pay first</small>
              <b>Up to {money(limit)}</b>
            </span>
          </div>
        )}
        <details>
          <summary className="lineRow">
            <ListChecks size={22} />
            <span>
              <small>Customer’s request</small>
              <b>{items.length + (items.length === 1 ? ' item' : ' items')}</b>
              <small>{items.map((x) => x.qty + ' ' + x.name).join(', ')}</small>
              {r.request.instructions && <small>{r.request.instructions}</small>}
            </span>
          </summary>
          {r.wanted && (
            <>
              <b>Changed list</b>
              <ItemsList items={items} />
              <b>Original request</b>
            </>
          )}
          <OriginalRequest request={r} />
        </details>
      </div>
      <small>Customer details appear after you accept.</small>
      <div className="riderAction">
        <Problem text={error} />
        <button className="primary" disabled={busy} onClick={() => act('accept')}>
          {again === 'accept' ? 'Try again' : 'Accept request'}
        </button>
        <button className="soft" disabled={busy} onClick={() => act('reject')}>
          Reject
        </button>
      </div>
    </div>
  )
}

// The customer changed an agreed list. Only the rider knows whether the food is already paid.
function ListAsk({ request: r, act, busy, error }) {
  if (!r.listAsk) return null
  return (
    <section className="warning stack" role="alert" aria-label="Customer changed the list">
      <h2>Do not buy yet</h2>
      <p>The customer wants to change the list to:</p>
      <ItemsList items={r.listAsk.items} />
      <p>Did you already pay for the food?</p>
      <button
        className="primary"
        disabled={busy}
        onClick={() => act('take-change', { changeId: r.listAsk.id, notPaid: true })}
      >
        Not paid. Use the new list
      </button>
      <button className="soft" disabled={busy} onClick={() => act('keep-list')}>
        Already paid. Keep the agreed list
      </button>
      <Problem text={error} />
    </section>
  )
}

// Kept for this visit: phones often reload the page after the camera was open.
const savedView = () => {
  try {
    return JSON.parse(sessionStorage.getItem('tripView'))
  } catch {
    return null
  }
}

// One booking, one step on each screen. The main button stays at the bottom, under the thumb.
function Trip({ request: r, user, refresh, leave }) {
  const { act, busy, error, fail, again } = useAction(r, refresh)
  const [view, setView] = useState(savedView),
    [chat, setChat] = useState(false),
    [revising, setRevising] = useState(null)
  const bought = r.status === 'purchased'
  const pin = bought ? r.pin : r.store?.pin
  const travels = bought || r.status === 'confirmed'
  // Each new status starts at its own first screen.
  const going = !!pin && (view?.at === r.id + r.status ? view.going : travels)
  function go(going) {
    const next = { at: r.id + r.status, going }
    try {
      sessionStorage.setItem('tripView', JSON.stringify(next))
    } catch {
      /* The first screen of this step shows after a reload. */
    }
    setView(next)
  }
  const photos = useMenuPhotos(r, refresh)
  const sender = !bought && <MenuSender photos={photos} />
  const changing = r.status === 'confirmed' && revising === r.agreed.id
  const props = { request: r, act, busy, fail, error, again }
  const lastReturn = r.status === 'claimed' && r.approvals?.at(-1)
  useTop(r.status + going + changing)
  const title = {
    claimed: 'Agree on the list',
    approval: 'Waiting for the customer',
    confirmed: changing ? 'Change the list' : 'Buy the items',
  }[r.status]
  const next = !travels ? 'Back to the list' : bought ? 'I am at the customer' : 'I am at the store'
  const talk = (
    <>
      <a className="soft" href={'tel:' + r.phone} aria-label={'Call ' + r.customerName}>
        <Phone size={20} /> Call
      </a>
      <button type="button" className="soft" onClick={() => setChat(true)}>
        <MessageCircle size={20} /> Chat
        <Unread count={r.unread} />
      </button>
    </>
  )
  const tools = (
    <div className="riderTools">
      {talk}
      {pin && (
        <button type="button" className="soft" onClick={() => go(true)}>
          <Navigation size={20} /> Directions
        </button>
      )}
    </div>
  )
  return (
    <div className="stack riderTask">
      <Back onClick={leave}>{r.reference}</Back>
      <CancelAsk request={r} />
      <ListAsk {...props} />
      <RiderNavigation
        request={r}
        hidden={!going}
        next={{ label: next, run: () => go(false) }}
        detail={bought ? [r.address, r.notes].filter(Boolean).join('. ') : r.store?.address}
      >
        {talk}
      </RiderNavigation>
      {/* Hidden, not removed, so that typed prices survive a look at the map. */}
      <div className="stack" hidden={going}>
        <Steps status={r.status} />
        {title && <h1>{title}</h1>}
        {!bought && tools}
        {r.status === 'approval' && <Problem text={error} />}
        {(r.status === 'claimed' || photos.queue.length > 0) && sender}
        <PhotoStrip request={r} ids={r.menuPhotos} />
        {r.status === 'claimed' && r.wanted && !(lastReturn?.at > r.wanted.at) && (
          <p className="warning" role="status">
            The customer changed the list. Check each item and price, then send it. Do not buy yet.
          </p>
        )}
        {lastReturn?.decision === 'return' && !(r.wanted?.at >= lastReturn.at) && (
          <p className="warning">Customer asked for changes: {lastReturn.reason}</p>
        )}
        {(r.status === 'claimed' || (changing && !r.listAsk)) && <ListForm {...props} />}
        {r.status === 'approval' && (
          <>
            <p role="status">The customer has the list. Do not buy yet.</p>
            <Priced request={r} />
          </>
        )}
        {/* Hidden, not removed: typed prices survive when the rider already paid. */}
        {r.status === 'confirmed' && !changing && (
          <div hidden={!!r.listAsk}>
            <BuyForm {...props} key={r.agreed.id} revise={() => setRevising(r.agreed.id)} />
          </div>
        )}
        {r.status === 'confirmed' && !r.listAsk && (
          <button
            type="button"
            className="link ops-danger"
            disabled={busy}
            onClick={() => setRevising(changing ? null : r.agreed.id)}
          >
            {changing ? 'Keep the agreed list' : 'Item missing or price is higher'}
          </button>
        )}
        {bought && <CollectForm {...props} />}
        {bought && tools}
        {!travels && (
          <ReasonButton
            label="Can’t reach customer"
            prompt="What happened? The request goes to other riders."
            busy={busy}
            onReason={(reason) => act('release', { reason })}
          />
        )}
        <div className="lines">
          <div className="lineRow">
            <MapPin size={22} className="toPin" />
            <span>
              <small>Deliver to</small>
              <b>{r.customerName}</b>
              <small>{r.address}</small>
              {r.notes && <small>{r.notes}</small>}
            </span>
          </div>
          <details open={r.status === 'claimed'}>
            <summary>Customer’s original request</summary>
            <OriginalRequest request={r} />
          </details>
          {travels && (
            <details>
              <summary>{bought ? 'Receipt and fees' : 'Agreed list and fees'}</summary>
              <div className="stack">
                <Priced request={r} />
                {bought && <Receipt request={r} />}
              </div>
            </details>
          )}
          {bought && <FailForm {...props} toJpeg={receiptJpeg} />}
        </div>
      </div>
      {chat && (
        <Modal title={'Chat with ' + r.customerName} size="screen" close={() => setChat(false)}>
          <Chat request={r} user={user}>
            {sender}
          </Chat>
        </Modal>
      )}
    </div>
  )
}

function Steps({ status }) {
  const names = ['List', 'Agreed', 'Buy', 'Deliver']
  const at = { claimed: 0, approval: 1, confirmed: 2, purchased: 3 }[status]
  return (
    <span className="steps" role="img" aria-label={'Step ' + (at + 1) + ' of 4: ' + names[at]}>
      {names.map((name, i) => (
        <span key={name} data-state={i < at ? 'done' : i === at ? 'now' : undefined}>
          {name}
        </span>
      ))}
    </span>
  )
}

const deliveries = (n) => n + (n === 1 ? ' delivery' : ' deliveries')

function Home({ state, refresh, trip, resume, see, gone, all, remit }) {
  const { online, requests, orders, serverTime: now } = state
  const open = requests.filter((r) => r.status === 'open')
  const active = orders.filter((o) => !orderClosed(o) && o.status !== 'open')
  const available = orders.filter((o) => o.status === 'open')
  const today = earned(all, now, 1)
  return (
    <>
      {gone && (
        <p role="status" className="notice">
          That request is no longer available.
        </p>
      )}
      <Duty until={online} travelling={!!trip} refresh={refresh} />
      {trip ? (
        <section className="stack riderPart">
          <div>
            <h2>
              Trip in progress <Unread count={trip.unread} />
            </h2>
            <p>{trip.status === 'purchased' ? 'To ' + trip.customerName : trip.store?.name}</p>
          </div>
          <button className="primary riderMain" onClick={resume}>
            Continue trip
          </button>
        </section>
      ) : (
        online &&
        (open.length ? (
          <section className="stack riderPart">
            <h2>{open.length === 1 ? '1 new request' : open.length + ' new requests'}</h2>
            <div className="lines">
              {open.map((r) => (
                <article className="stack riderNew" key={r.id} aria-label={'Request ' + r.reference}>
                  <div className="row">
                    <div>
                      <h3>{r.store?.name ?? r.area}</h3>
                      <p>Deliver to {r.area}</p>
                    </div>
                    <div className="riderKeeps">
                      <small>You keep</small>
                      <strong className="riderKeep">{money(r.riderPay)}</strong>
                    </div>
                  </div>
                  <button className="primary riderMain" onClick={() => see(r.id)}>
                    See request
                  </button>
                </article>
              ))}
            </div>
          </section>
        ) : (
          <div className="emptyState">
            <BellRing size={40} />
            <h2>Waiting for a request</h2>
            <p>Keep your sound on.</p>
          </div>
        ))
      )}
      {active.length > 0 && <Queue title="My deliveries" orders={active} now={now} refresh={refresh} />}
      {available.length > 0 && (
        <Queue title="Available orders" orders={available} now={now} refresh={refresh} />
      )}
      <section className="riderPart" aria-label="Today">
        <span>Earned today</span>
        <strong className="riderAmount">{money(today.pay)}</strong>
        <b>{deliveries(today.list.length)}</b>
        {remit && (
          <div className="row rule">
            <span>{remit.due < 0 ? 'PASA-BUY owes you' : 'Cash to remit'}</span>
            <b>{money(Math.abs(remit.due))}</b>
          </div>
        )}
      </section>
      <AlertSettings compact />
    </>
  )
}

const periods = [
  [1, 'Today'],
  [7, '7 days'],
  [0, 'All'],
]

function Money({ all, now, data, error, user }) {
  const [days, setDays] = useState(1)
  const { list, pay } = earned(all, now, days)
  const carrying = all.filter((r) => r.status === 'purchased').reduce((sum, r) => sum + r.food, 0)
  return (
    <>
      <div className="riderPeriods" role="group" aria-label="Period">
        {periods.map(([n, name]) => (
          <button key={n} className="soft" aria-pressed={days === n} onClick={() => setDays(n)}>
            {name}
          </button>
        ))}
      </div>
      <section aria-label="Earnings">
        <span>You earned</span>
        <strong className="riderAmount">{money(pay)}</strong>
        <b>{deliveries(list.length)}</b>
        {list.length > 0 && (
          <div className="row rule">
            <span>Your food money, paid back</span>
            <b>{money(list.reduce((sum, r) => sum + r.food, 0))}</b>
          </div>
        )}
        {carrying > 0 && (
          <div className="row rule">
            <span>Food you paid, not collected yet</span>
            <b>{money(carrying)}</b>
          </div>
        )}
      </section>
      {error && <Problem text={error} />}
      {!data && !error && <Skeleton />}
      {data &&
        (data.bookings.length || data.remittances.length ? (
          <RiderAccount name={user.name} {...data} />
        ) : (
          <p className="riderPart">No completed bookings to remit yet.</p>
        ))}
    </>
  )
}

const tabs = [
  ['Home', House],
  ['Money', Wallet, 'My money'],
  ['History', Clock, 'My history'],
]

export default function Rider({ state, refresh, open }) {
  const [tab, setTab] = useState('Home'),
    [seen, setSeen] = useState(null),
    [left, setLeft] = useState(null)
  const { user, orders, requests, serverTime: now } = state
  const all = [...orders, ...requests.map(asOrder)]
  const trip = requests.find(trackable)
  const away = !!trip && left === trip.id
  const offer = !trip && requests.find((r) => r.id === seen && r.status === 'open')
  // Loaded again after each finished booking, each confirmed repayment and each change of screen.
  const { data, error } = useRemittances(tab + moneyVersion(requests))
  // An accepted request is a trip now, not an opened request.
  useEffect(() => {
    if (trip) setSeen(null)
  }, [trip?.id])
  const past = requests.filter(closed)
  const oldPast = orders.filter(orderClosed)
  const show = (name) => {
    setTab(name)
    setSeen(null)
  }
  const inTabs = !offer && (!trip || away)
  useTop(tab + inTabs)
  return (
    <div className="ops rider">
      {/* Hidden, not removed: the customer keeps seeing the rider on the map. */}
      {trip && (
        <div hidden={away}>
          <Trip
            key={trip.id}
            request={trip}
            user={user}
            refresh={refresh}
            leave={() => {
              show('Home')
              setLeft(trip.id)
            }}
          />
        </div>
      )}
      {offer && (
        <Offer
          key={offer.id}
          request={offer}
          refresh={refresh}
          now={now}
          limit={state.settings.limits?.food}
          leave={() => setSeen(null)}
        />
      )}
      {inTabs && (
        <>
          {tab !== 'Home' && <h1>{tabs.find(([name]) => name === tab)[2]}</h1>}
          {tab === 'Home' && (
            <Home
              {...{ state, refresh, trip, all }}
              resume={() => setLeft(null)}
              see={setSeen}
              gone={!!seen && !trip}
              remit={data && balance(data.bookings, data.remittances)}
            />
          )}
          {tab === 'Money' && <Money {...{ all, now, data, error, user }} />}
          {tab === 'History' && (
            <>
              {past.length > 0 && <PastRequests requests={past} user={user} />}
              {oldPast.length > 0 && <History orders={oldPast} />}
              {!past.length && !oldPast.length && (
                <div className="emptyState">
                  <Clock size={40} />
                  <h2>No finished bookings yet</h2>
                  <p>Your deliveries appear here.</p>
                </div>
              )}
            </>
          )}
          <nav className="bottomNav riderNav" aria-label="Main">
            {tabs.map(([name, Icon]) => (
              <button
                key={name}
                aria-current={tab === name ? 'page' : undefined}
                onClick={() => show(name)}
              >
                <Icon size={23} /> {name}
                {name === 'Home' && <Unread count={trip?.unread} />}
              </button>
            ))}
            <button onClick={() => open('account')}>
              <UserRound size={23} /> Account
            </button>
          </nav>
        </>
      )}
    </div>
  )
}
