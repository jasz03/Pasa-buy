import React, { useEffect, useState } from 'react'
import {
  ArrowLeft,
  BellRing,
  History as Clock,
  House,
  MessageCircle,
  Navigation,
  Phone,
  RefreshCw,
  UserRound,
  Wallet,
} from 'lucide-react'
import { api, Modal, money, stamp, Unread } from './ui'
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
  receiptJpeg,
  useAction,
} from './OpsRequests'
import { RiderAccount, useRemittances } from './Remittance'
import { Chat, FeeLines, ItemsList, PricedList, Receipt } from './RequestParts'
import { RiderNavigation, trackable } from './Tracking'
import { minutesInStep, waitText } from '../shared/attention'
import { balance, earned } from '../shared/earnings'

// Every screen starts at its top.
function useTop(screen) {
  // New browsers return a promise here, which must not become the effect's cleanup.
  useEffect(() => {
    scrollTo(0, 0)
  }, [screen])
}

function Duty({ until, refresh }) {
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
    <section className="panel stack" aria-label="Your status">
      <div className={until ? 'row' : 'stack'}>
        <div>
          <h2>{until ? 'You are online' : 'You are offline'}</h2>
          <p>
            {until
              ? 'Until ' + stamp(until) + ', or until you log out.'
              : 'Go online to see new requests and get alerts for them.'}
          </p>
        </div>
        <button
          className={until ? 'soft' : 'primary riderMain'}
          disabled={busy}
          onClick={() => change(!until)}
        >
          {until ? 'Go offline' : 'Go online'}
        </button>
      </div>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </section>
  )
}

function OriginalRequest({ request: r, open }) {
  return (
    <details className="panel" open={open}>
      <summary>Customer’s original request</summary>
      <div className="stack">
        {r.request.text && <pre className="originalRequest">{r.request.text}</pre>}
        <ItemsList items={r.request.items} />
        {r.request.instructions && <p className="notice">{r.request.instructions}</p>}
      </div>
    </details>
  )
}

function Priced({ request: r }) {
  const list = r.proposal ?? r.purchase ?? r.agreed
  return (
    <>
      <PricedList
        list={list}
        original={r.request.items}
        foodLabel={r.purchase ? 'Food paid' : 'Food, up to'}
      />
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

const Problem = ({ text }) =>
  text ? (
    <p role="alert" className="warning">
      {text}
    </p>
  ) : null

const Back = ({ onClick, children }) => (
  <div className="row">
    <button type="button" className="link" onClick={onClick}>
      <ArrowLeft size={20} /> Home
    </button>
    <small>{children}</small>
  </div>
)

function Offer({ request: r, refresh, now, limit, leave }) {
  const { act, busy, error } = useAction(r, refresh, (action) => action === 'reject' && leave())
  const waited = minutesInStep(r, now)
  useTop(r.id)
  return (
    <div className="stack riderTask">
      <Back onClick={leave}>{waited ? waitText(waited) + ' ago' : 'Just now'}</Back>
      <h1>New request</h1>
      <Problem text={error} />
      <section className="panel">
        <span>You keep</span>
        <strong className="riderAmount">{money(r.riderPay)}</strong>
        <span>
          Delivery fee {money(r.fee)} · you remit {money(r.platform)}
        </span>
      </section>
      <section className="panel stack">
        {r.store && (
          <div>
            <span>Buy from</span>
            <h2>{r.store.name}</h2>
            {r.store.address && <p>{r.store.address}</p>}
            <a
              className="callLink"
              href={
                'https://www.google.com/maps/dir/?api=1&destination=' +
                r.store.pin.lat +
                ',' +
                r.store.pin.lng
              }
              target="_blank"
              rel="noreferrer"
            >
              <Navigation size={17} /> See the store on Google Maps
            </a>
          </div>
        )}
        <div className="row rule">
          <span>Deliver to</span>
          <b>{r.area}</b>
        </div>
        {limit && (
          <div className="row rule">
            <span>Food you may pay first</span>
            <b>up to {money(limit)}</b>
          </div>
        )}
      </section>
      <OriginalRequest request={r} open />
      <p>Customer details appear after you accept.</p>
      <div className="riderAction">
        <button className="primary" disabled={busy} onClick={() => act('accept')}>
          Accept request
        </button>
        <button className="soft" disabled={busy} onClick={() => act('reject')}>
          Reject
        </button>
      </div>
    </div>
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
  const { act, busy, error, fail } = useAction(r, refresh)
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
  const changing = r.status === 'confirmed' && revising === r.agreed.id
  const props = { request: r, act, busy, fail }
  const lastReturn = r.status === 'claimed' && r.approvals?.at(-1)
  useTop(r.status + going + changing)
  const title = {
    claimed: 'Agree on the list',
    approval: 'Waiting for the customer',
    confirmed: changing ? 'Change the list' : 'Buy the items',
    purchased: 'Collect cash',
  }[r.status]
  const next = !travels ? 'Back to the list' : bought ? 'I am at the customer' : 'I am at the store'
  return (
    <div className="stack riderTask">
      <Back onClick={leave}>{r.reference}</Back>
      <Steps status={r.status} />
      <CancelAsk request={r} />
      {!going && <h1>{title}</h1>}
      <RiderNavigation request={r} hidden={!going} next={{ label: next, run: () => go(false) }} />
      <div className="riderTools">
        <a className="soft" href={'tel:' + r.phone} aria-label={'Call ' + r.customerName}>
          <Phone size={20} /> Call
        </a>
        <button type="button" className="soft" onClick={() => setChat(true)}>
          <MessageCircle size={20} /> Chat
          <Unread count={r.unread} />
        </button>
        {pin && !going && (
          <button type="button" className="soft" onClick={() => go(true)}>
            <Navigation size={20} /> Directions
          </button>
        )}
      </div>
      {going && !bought && r.store.address && <p className="panel">Store address: {r.store.address}</p>}
      {(bought || !travels) && (
        <section className="panel">
          <span>Customer</span>
          <h2>{r.customerName}</h2>
          <p>{r.address}</p>
          {r.notes && <p>{r.notes}</p>}
        </section>
      )}
      <Problem text={error} />
      {lastReturn?.decision === 'return' && (
        <p className="warning">Customer asked for changes: {lastReturn.reason}</p>
      )}
      {r.status === 'claimed' && <OriginalRequest request={r} open />}
      {/* Hidden, not removed, so that typed prices survive a look at the map. */}
      <div className="stack" hidden={going}>
        {(r.status === 'claimed' || changing) && <ListForm {...props} />}
        {r.status === 'approval' && (
          <section className="panel stack">
            <p role="status">The customer has the list. Do not buy yet.</p>
            <Priced request={r} />
          </section>
        )}
        {r.status === 'confirmed' && !changing && <BuyForm {...props} key={r.agreed.id} />}
        {r.status === 'confirmed' && (
          <button
            type="button"
            className="soft"
            disabled={busy}
            onClick={() => setRevising(changing ? null : r.agreed.id)}
          >
            {changing ? 'Keep the agreed list' : 'Item missing or price is higher'}
          </button>
        )}
        {bought && <CollectForm {...props} />}
        {bought && (
          <div className="panel">
            <FailForm {...props} toJpeg={receiptJpeg} />
          </div>
        )}
        {!travels && (
          <ReasonButton
            label="Can’t reach customer"
            prompt="What happened? The request goes to other riders."
            busy={busy}
            onReason={(reason) => act('release', { reason })}
          />
        )}
      </div>
      {r.status !== 'claimed' && <OriginalRequest request={r} />}
      {travels && (
        <details className="panel">
          <summary>{bought ? 'Receipt and fees' : 'Agreed list and fees'}</summary>
          <div className="stack">
            <Priced request={r} />
            {bought && <Receipt request={r} />}
          </div>
        </details>
      )}
      {chat && (
        <Modal title={'Chat with ' + r.customerName} close={() => setChat(false)}>
          <Chat request={r} user={user} />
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
      <Duty until={online} refresh={refresh} />
      <AlertSettings compact />
      {trip ? (
        <section className="panel stack">
          <div className="row">
            <h2>Trip in progress</h2>
            <Unread count={trip.unread} />
          </div>
          <p>{trip.status === 'purchased' ? 'To ' + trip.customerName : trip.store?.name}</p>
          <button className="primary riderMain" onClick={resume}>
            Continue trip
          </button>
        </section>
      ) : (
        <section className="stack">
          <h2>
            New requests <small>({open.length})</small>
          </h2>
          {open.map((r) => (
            <article className="panel stack" key={r.id} aria-label={'Request ' + r.reference}>
              <div className="row">
                <span>You keep</span>
                <strong className="riderKeep">{money(r.riderPay)}</strong>
              </div>
              <div>
                <h3>{r.store?.name ?? r.area}</h3>
                <p>Deliver to {r.area}</p>
              </div>
              <button className="primary riderMain" onClick={() => see(r.id)}>
                See request
              </button>
            </article>
          ))}
          {!open.length && (
            <div className="panel riderWait">
              <BellRing size={30} />
              <p>
                {online
                  ? 'Waiting for a request. Keep your sound on.'
                  : 'Go online to see new requests.'}
              </p>
            </div>
          )}
        </section>
      )}
      {active.length > 0 && <Queue title="My deliveries" orders={active} now={now} refresh={refresh} />}
      {available.length > 0 && (
        <Queue title="Available orders" orders={available} now={now} refresh={refresh} />
      )}
      <section className="panel" aria-label="Today">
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
      <section className="panel" aria-label="Earnings">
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
      {data &&
        (data.bookings.length || data.remittances.length ? (
          <RiderAccount name={user.name} {...data} />
        ) : (
          <p className="panel">No completed bookings to remit yet.</p>
        ))}
    </>
  )
}

const tabs = [
  ['Home', House, 'Rider dashboard'],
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
  const { data, error } = useRemittances(
    [tab, ...requests.filter(closed).map((r) => r.id + (r.failure?.settledAt ?? ''))].join()
  )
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
          <div className="ops-header">
            <h1>{tabs.find(([name]) => name === tab)[2]}</h1>
            <button className="link" onClick={refresh} aria-label="Refresh orders">
              <RefreshCw size={15} />
              {stamp(now)}
            </button>
          </div>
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
              {past.length > 0 && <PastRequests requests={past} user={user} refresh={refresh} />}
              {oldPast.length > 0 && <History orders={oldPast} />}
              {!past.length && !oldPast.length && <p className="panel">No finished bookings yet.</p>}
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
