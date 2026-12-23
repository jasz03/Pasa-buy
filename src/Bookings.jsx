import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Bike, Check, ChevronRight, Moon, Navigation, Phone, UserRound } from 'lucide-react'
import { api, money, Skeleton, stamp } from './ui'
import {
  CancelAsk,
  Failure,
  FailForm,
  isSearch,
  needsAction,
  notPaidText,
  Reassign,
  RecordForRider,
} from './Incidents'
import { closed, ReasonButton, receiptJpeg, useAction } from './OpsRequests'
import { Report } from './Reports'
import { Chat, FeeLines, ItemsList, PricedList, Receipt, Steps } from './RequestParts'
import { DetailsRemoved } from './Support'
import { RiderLocation, trackable } from './Tracking'
import { attentionKinds, minutesInStep, waitText, mayHavePaid } from '../shared/attention'

const statuses = {
  open: 'Waiting for a rider',
  claimed: 'Checking the list',
  approval: 'Waiting for the customer',
  confirmed: 'Buying',
  purchased: 'Delivering',
  completed: 'Delivered',
  cancelled: 'Cancelled',
  failed: 'Delivery failed',
}
const shownAtOnce = 30
const endedAt = (r) => r.completedAt ?? r.cancelledAt ?? r.failure?.at
const progressText = (r, now) =>
  statuses[r.status] + ' · ' + (closed(r) ? stamp(endedAt(r)) : waitText(minutesInStep(r, now)))
const routeText = (r) => (r.store?.name ?? 'No store pinned') + ' to ' + r.area

export function BookingRow({ request: r, reasons, now, open, current, tag }) {
  return (
    <button type="button" className="bookingRow" aria-current={current} onClick={() => open(r.id)}>
      <span className="place">
        <b>{routeText(r)}</b>
        <small>
          {r.reference} · {r.riderName || 'No rider'}
        </small>
        {!tag && <small>{progressText(r, now)}</small>}
        {reasons && <b className="needs">{attentionKinds[reasons[0].kind][0]}</b>}
      </span>
      {tag && <small className="tag">{progressText(r, now)}</small>}
      <ChevronRight size={20} />
    </button>
  )
}

// Who can ride now. A busy rider shows the booking they work on.
export function RiderList({ riders, requests }) {
  const rank = (x) => (x.online && x.free ? 0 : !x.free ? 1 : 2)
  if (!riders.length) return <p>No rider accounts yet. Add one under People.</p>
  return (
    <ul className="plainList">
      {[...riders]
        .sort((a, b) => rank(a) - rank(b))
        .map((x) => {
          const trip = requests.find((r) => r.riderId === x.id && trackable(r))
          const [tone, Icon, text] = !x.free
            ? ['', Bike, trip ? statuses[trip.status] + ' · ' + trip.reference : 'Old menu order']
            : x.online
              ? ['ok', Check, 'Online · free']
              : ['', Moon, 'Offline']
          return (
            <li key={x.id}>
              <span className="tile" data-tone={tone}>
                <Icon size={22} />
              </span>
              <span className="place">
                <b>{x.name}</b>
                <small>
                  {text}
                  {!x.phone && ' · No mobile number'}
                </small>
              </span>
              {x.phone && (
                <a className="soft" href={'tel:' + x.phone} aria-label={'Call ' + x.name}>
                  <Phone size={18} />
                </a>
              )}
            </li>
          )
        })}
    </ul>
  )
}

function Timeline({ request: r }) {
  const [events, setEvents] = useState(null)
  const [error, fail] = useState('')
  // Loaded again whenever something about the booking changes.
  const version = JSON.stringify(r)
  useEffect(() => {
    let active = true
    api('requests/' + r.id + '/timeline').then(
      (x) => {
        if (!active) return
        setEvents(x.events)
        fail('')
      },
      (e) => active && fail(e.message)
    )
    return () => {
      active = false
    }
  }, [version])
  if (error) return <p className="warning">The timeline could not be loaded. {error}</p>
  if (!events) return <Skeleton label="Loading the timeline" />
  return (
    <ol className="timeline" aria-label="Timeline">
      {events.map((e, i) => (
        <li key={i}>
          <small>{stamp(e.at)}</small>
          <span>{e.text}</span>
        </li>
      ))}
    </ol>
  )
}

function ListAndMoney({ request: r }) {
  const priced = r.proposal ?? r.purchase ?? r.agreed
  return (
    <div className="stack">
      {!r.erasedAt && <h3>Customer’s original request</h3>}
      {r.request.text && <pre className="originalRequest">{r.request.text}</pre>}
      <ItemsList items={r.request.items} />
      {r.request.instructions && <p className="notice">{r.request.instructions}</p>}
      {r.wanted && (
        <>
          <h3>Customer’s changed list</h3>
          <ItemsList items={r.wanted.items} />
        </>
      )}
      {r.status === 'confirmed' && r.listAsk && (
        <div className="notice">
          <b>Customer wants to change the agreed list. The rider must answer.</b>
          <ItemsList items={r.listAsk.items} />
        </div>
      )}
      {priced && (
        <>
          <h3>{r.purchase ? 'Bought' : r.proposal ? 'Final list, not agreed yet' : 'Agreed list'}</h3>
          <PricedList list={priced} request={r} foodLabel={r.purchase ? 'Food paid' : 'Food, up to'} />
        </>
      )}
      {priced && !r.failure ? (
        <FeeLines
          request={r}
          extras={(r.proposal ?? r).extras}
          total={r.total ?? priced.total}
          totalLabel={r.purchase ? 'Collect in cash' : 'Estimated total'}
        />
      ) : (
        <div className="row rule">
          <span>Delivery fee</span>
          <b>{money(r.fee)}</b>
        </div>
      )}
      {!r.failure && (
        <small>
          Rider keeps {money(r.riderPay)} · Remits {money(r.platform)} ({r.share}% of delivery)
        </small>
      )}
      {r.purchase && <Receipt request={r} />}
    </div>
  )
}

const Directions = ({ pin, children }) => (
  <a
    className="callLink"
    href={'https://www.google.com/maps/dir/?api=1&destination=' + pin.lat + ',' + pin.lng}
    target="_blank"
    rel="noreferrer"
  >
    <Navigation size={17} /> {children}
  </a>
)

function Places({ request: r }) {
  return (
    <div className="stack">
      {trackable(r) && <RiderLocation request={r} />}
      {r.store && (
        <div>
          <b>Store: {r.store.name}</b>
          {r.store.address && <p>{r.store.address}</p>}
          <Directions pin={r.store.pin}>Directions to store</Directions>
        </div>
      )}
      {r.pin && (
        <div>
          <b>Deliver to: {r.address}</b>
          {r.notes && <p>{r.notes}</p>}
          <Directions pin={r.pin}>Directions to customer</Directions>
        </div>
      )}
    </div>
  )
}

function Person({ role, icon: Icon, name, phone }) {
  return (
    <div className="lineRow">
      <Icon size={22} />
      <span>
        <small>{role}</small>
        <b>{name || 'No rider yet'}</b>
      </span>
      {phone && (
        <a className="soft" href={'tel:' + phone} aria-label={'Call ' + name}>
          <Phone size={18} /> Call
        </a>
      )}
    </div>
  )
}

// One booking: the decision first, then who to call, then the details.
function Booking({ request: r, reasons = [], state, refresh, back }) {
  const { act, busy, error, fail } = useAction(r, refresh)
  const [tab, setTab] = useState('Timeline')
  const card = useRef(null)
  const { user, riders, requests, serverTime: now } = state
  const props = { request: r, act, busy }
  const reports = r.reports ?? []
  const tabs = ['Timeline', 'List and money', 'Map', ...(r.riderId && !r.erasedAt ? ['Chat'] : [])]
  // These two have their own forms below; the others only need words.
  const plain = reasons.filter((x) => !['report', 'cancel', 'failed'].includes(x.kind)).slice(0, 1)
  const stuck = plain.some((x) => x.kind === 'stuck')
  // While the customer has the list, only they can move the booking. A rider may have no number yet.
  const callFirst =
    r.status === 'approval' || !r.riderPhone
      ? { role: 'customer', phone: r.phone }
      : { role: 'rider', phone: r.riderPhone }
  useEffect(() => {
    card.current.focus({ preventScroll: true })
    if (innerWidth < 1000) scrollTo(0, 0)
    else if (card.current.getBoundingClientRect().top < 0) card.current.scrollIntoView()
  }, [])
  return (
    <article ref={card} tabIndex={-1} className="stack" aria-label={'Request ' + r.reference}>
      <div className="bookingBack">
        <button type="button" className="link" onClick={back}>
          <ArrowLeft size={20} /> All bookings
        </button>
      </div>
      <div className="row bookingHead">
        <div>
          <h2>{r.reference}</h2>
          <p>{routeText(r)}</p>
        </div>
        <b className="ops-status" data-status={r.status}>
          {progressText(r, now)}
        </b>
      </div>
      <Steps status={r.status} />
      {reports
        .filter((x) => !x.closedAt)
        .map((x) => (
          <Report key={x.id} report={x} request={r} refresh={refresh} />
        ))}
      <CancelAsk {...props} admin />
      {r.failure && <Failure {...props} admin />}
      {plain.map((x) => (
        <div className="warning" key={x.kind}>
          <h3>{attentionKinds[x.kind][0]}</h3>
          <p>{attentionKinds[x.kind][1]}</p>
          {x.kind === 'stuck' && (
            <div className="warningActions">
              {callFirst.phone && (
                <a className="primary" href={'tel:' + callFirst.phone}>
                  <Phone size={18} /> Call {callFirst.role}
                </a>
              )}
              <Reassign {...props} riders={riders} />
            </div>
          )}
        </div>
      ))}
      {plain.some((x) => isSearch(x.kind)) && (
        <section>
          <h3>Riders</h3>
          <RiderList riders={riders} requests={requests} />
        </section>
      )}
      {r.cancelReason && <p>Cancelled: {r.cancelReason}</p>}
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      <DetailsRemoved request={r} />
      <div className="lines">
        <Person role="Customer" icon={UserRound} name={r.customerName} phone={r.phone} />
        <Person role="Rider" icon={Bike} name={r.riderName} phone={r.riderPhone} />
      </div>
      <div className="choices" role="group" aria-label="Booking details">
        {tabs.map((name) => (
          <button key={name} className="soft" aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </div>
      {tab === 'Timeline' && <Timeline request={r} />}
      {tab === 'List and money' && <ListAndMoney request={r} />}
      {tab === 'Map' && <Places request={r} />}
      {tab === 'Chat' && <Chat request={r} user={user} />}
      {reports
        .filter((x) => x.closedAt)
        .map((x) => (
          <Report key={x.id} report={x} request={r} refresh={refresh} />
        ))}
      {!closed(r) && (
        <div className="lines">
          {trackable(r) && !stuck && <Reassign {...props} riders={riders} />}
          {['confirmed', 'purchased'].includes(r.status) && (
            <RecordForRider key={r.status} {...props} fail={fail} toJpeg={receiptJpeg} />
          )}
          {r.status === 'purchased' && <FailForm {...{ act, busy, fail }} admin toJpeg={receiptJpeg} />}
          {r.status !== 'purchased' && !r.cancelAsk && (
            <ReasonButton
              label="Cancel request"
              prompt="Reason for cancelling"
              confirm={mayHavePaid(r) && notPaidText(r)}
              busy={busy}
              onReason={(reason) => act('cancel', { reason, notPaid: mayHavePaid(r) })}
            />
          )}
        </div>
      )}
    </article>
  )
}

const openReports = (r) => (r.reports ?? []).filter((x) => !x.closedAt).length
const words = (r) =>
  [r.reference, r.customerName, r.riderName, r.store?.name].filter(Boolean).join(' ').toLowerCase()

export default function Bookings({ state, refresh, selected, select }) {
  const { requests, serverTime: now } = state
  const urgent = needsAction(state)
  const reasons = new Map(urgent.map(([r, list]) => [r.id, list]))
  const [filter, setFilter] = useState(() => (urgent.length ? 'action' : 'going'))
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState(shownAtOnce)
  const listTop = useRef(0)
  const by = (test) => requests.filter(test)
  const filters = {
    action: ['Needs action', urgent.map(([r]) => r), urgent.length],
    open: ['Waiting', by((r) => r.status === 'open')],
    going: ['In progress', by(trackable)],
    // Answered reports stay under Problems, after the open ones.
    problems: [
      'Problems',
      by((r) => r.reports?.length).sort((a, b) => openReports(b) - openReports(a)),
      requests.filter(openReports).length,
    ],
    done: ['Delivered', by((r) => r.status === 'completed'), null],
    ended: ['Cancelled or failed', by((r) => ['cancelled', 'failed'].includes(r.status)), null],
  }
  const text = search.trim().toLowerCase()
  const list = text ? by((r) => words(r).includes(text)) : filters[filter][1]
  const booking = requests.find((r) => r.id === selected)
  const given = by((r) => r.reports).flatMap((r) => r.reports.map((x) => x.refund))
  function back() {
    select(null)
    requestAnimationFrame(() => scrollTo(0, listTop.current))
  }
  return (
    <div className="bookings" data-open={!!booking}>
      <div className="bookingTools">
        <div className="choices" role="group" aria-label="Show bookings">
          {Object.entries(filters).map(([key, [name, found, count = found.length]]) => (
            <button
              key={key}
              className="soft"
              aria-pressed={!text && filter === key}
              onClick={() => {
                setFilter(key)
                setSearch('')
                setShown(shownAtOnce)
              }}
            >
              {name} {count}
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Search all bookings"
          placeholder="Reference, customer, rider or store"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setShown(shownAtOnce)
          }}
        />
      </div>
      <section className="bookingList" aria-label="Bookings">
        {!text && filter === 'problems' && list.length > 0 && (
          <small>
            Money given back, all time: {money(given.reduce((sum, x) => sum + x, 0))}. It is not
            subtracted under Revenue.
          </small>
        )}
        {!list.length && <p>{text ? 'No matching bookings.' : 'No bookings here right now.'}</p>}
        {list.slice(0, shown).map((r) => (
          <BookingRow
            key={r.id}
            request={r}
            reasons={reasons.get(r.id)}
            now={now}
            current={r.id === selected}
            open={(id) => {
              listTop.current = scrollY
              select(id)
            }}
          />
        ))}
        {list.length > shown && (
          <button className="link" onClick={() => setShown(shown + shownAtOnce)}>
            Show more ({list.length - shown})
          </button>
        )}
      </section>
      {booking ? (
        <Booking
          key={booking.id}
          request={booking}
          reasons={reasons.get(booking.id)}
          {...{ state, refresh, back }}
        />
      ) : (
        <p className="bookingEmpty">Choose a booking to see its details here.</p>
      )}
    </div>
  )
}
