import React, { useEffect, useState } from 'react'
import { Download, HandCoins, House, RefreshCw, Settings, ShoppingBag, Users } from 'lucide-react'
import { api, money, stamp } from './ui'
import { ZoneEditor } from './Map'
import { closed, History, Queue } from './OpsOrders'
import { Fees, Service, Menu } from './OpsSettings'
import { Customers, Riders } from './People'
import { asOrder } from './OpsRequests'
import Remittance from './Remittance'
import SystemStatus from './SystemStatus'
import { needsAction } from './Incidents'
import { AlertSettings } from './Alerts'
import AdminHome from './AdminHome'
import Bookings from './Bookings'
import Rider from './Rider'
import { day } from '../shared/earnings'
import { durationText, trialReport } from '../shared/report'
import './operations.css'

const totals = (orders) => {
  const amounts = { food: 0, fee: 0, total: 0, platform: 0, riderPay: 0 }
  for (const order of orders) for (const key of Object.keys(amounts)) amounts[key] += order[key]
  return amounts
}

function exportReport(orders) {
  // Only export server-generated UUIDs, dates and numeric amounts, never untrusted free text.
  const rows = [
    [
      'Order ID',
      'Completed date PHT',
      'Net COD PHP',
      'Food recovery PHP',
      'Delivery PHP',
      'Rider pay PHP',
      'Platform PHP',
    ],
  ]
  for (const o of orders)
    rows.push([
      o.id,
      day(o.completedAt),
      ...[o.total, o.food, o.fee, o.riderPay, o.platform].map((v) => (v / 100).toFixed(2)),
    ])
  const link = document.createElement('a')
  link.download = 'pasabuy-completed.csv'
  link.href = URL.createObjectURL(
    new Blob([rows.map((r) => r.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  )
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function Metrics({ entries }) {
  return (
    <div className="stats">
      {entries.map(([title, value, hint]) => (
        <div key={title}>
          <span>{title}</span>
          <strong>{value}</strong>
          <small>{hint}</small>
        </div>
      ))}
    </div>
  )
}

// The days of a report: a list to choose from, and a test for one time.
function usePeriod(now) {
  const [range, setRange] = useState('all')
  const [from, setFrom] = useState(day(now))
  const [to, setTo] = useState(day(now))
  const start =
    range === 'all' ? '' : range === 'custom' ? from : day(now - (Number(range) - 1) * 86400000)
  const end = range === 'custom' ? to : day(now)
  const invalidRange = range === 'custom' && (!from || !to || to < from)
  const inRange = (time) => !invalidRange && day(time) >= start && day(time) <= end
  const picker = (
    <>
      <select aria-label="Report period" value={range} onChange={(e) => setRange(e.target.value)}>
        <option value="all">All time</option>
        <option value="1">Today</option>
        <option value="7">Last 7 days</option>
        <option value="30">Last 30 days</option>
        <option value="custom">Custom dates</option>
      </select>
      {range === 'custom' && (
        <>
          <label>
            From
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </label>
        </>
      )}
    </>
  )
  const warning = invalidRange && <p className="warning">Choose a valid start and end date.</p>
  return { inRange, picker, warning }
}

function Revenue({ orders, now }) {
  const { inRange, picker, warning } = usePeriod(now)
  const completed = orders
    .filter((o) => o.status === 'completed' && inRange(o.completedAt))
    .sort((a, b) => b.completedAt - a.completedAt)
  const sum = totals(completed)
  const lost = orders
    .filter((o) => o.failure?.settledAt && inRange(o.failure.settledAt))
    .reduce((total, o) => total + o.food, 0)
  return (
    <>
      <div className="ops-header">
        <div>
          <h2>Delivery revenue</h2>
          <p>Completed orders only · Philippine time</p>
        </div>
        <div className="ops-range">
          {picker}
          <button className="soft" disabled={!completed.length} onClick={() => exportReport(completed)}>
            <Download size={17} /> Export CSV
          </button>
        </div>
      </div>
      {warning}
      <Metrics
        entries={[
          ['Platform revenue', money(sum.platform), 'Share of delivery charges'],
          ['Rider pay', money(sum.riderPay), 'Excludes food recovery'],
          ['Food recovery', money(sum.food), 'Personal advances repaid'],
          ['Net COD collected', money(sum.total), 'Cash received less change'],
        ]}
      />
      {lost > 0 && (
        <p className="warning">
          Food repaid to riders for failed deliveries: <b>{money(lost)}</b>. This is not taken off the
          platform revenue above.
        </p>
      )}
      <section className="stack">
        <div className="ops-header">
          <h2>
            Completed orders <small>({completed.length})</small>
          </h2>
          <span>
            Delivery charges · <strong>{money(sum.fee)}</strong>
          </span>
        </div>
        <History orders={completed} admin />
      </section>
    </>
  )
}

function Trial({ requests, now }) {
  const { inRange, picker, warning } = usePeriod(now)
  const r = trialReport(requests, inRange)
  const going = r.requests - r.completed - r.failed - r.cancelled
  return (
    <>
      <div className="ops-header">
        <div>
          <h2>Trial report</h2>
          <p>Bookings by the day they were sent · Philippine time</p>
        </div>
        <div className="ops-range">{picker}</div>
      </div>
      {warning}
      <Metrics
        entries={[
          ['Requests', r.requests, r.cancelled + ' cancelled · ' + going + ' still open'],
          ['Accepted', r.accepted, 'By a rider, also if cancelled later'],
          ['Completed', r.completed, 'Delivered and paid'],
          ['Failed', r.failed, 'Food bought but not delivered'],
        ]}
      />
      <div>
        <div className="row rule">
          <span>Usual time from request to delivery</span>
          <b>{r.time === null ? 'No deliveries yet' : durationText(r.time)}</b>
        </div>
        {r.time !== null && (
          <div className="row rule">
            <span>Slowest delivery</span>
            <b>{durationText(r.slowest)}</b>
          </div>
        )}
        <div className="row rule">
          <span>Repeat customers (2 or more deliveries)</span>
          <b>
            {r.repeat} of {r.customers}
          </b>
        </div>
      </div>
      <p>
        The usual time is the middle one: half of the deliveries were faster. Old menu orders are not
        counted.
      </p>
    </>
  )
}

// Each menu item, and the tools inside it.
const menu = {
  Home: [House],
  Bookings: [ShoppingBag],
  Money: [HandCoins, 'Remittance', 'Revenue', 'Trial report'],
  People: [Users, 'Riders', 'Customers'],
  Settings: [Settings, 'Service', 'Fees', 'Zones', 'Alerts', 'Old orders', 'Old menu'],
}

export default function Operations({ state, refresh, open, error }) {
  return state.user.role === 'admin' ? (
    <Admin state={state} refresh={refresh} error={error} />
  ) : (
    <Rider state={state} refresh={refresh} open={open} />
  )
}

function Admin({ state, refresh, error }) {
  const [{ page, tool, target }, go] = useState({ page: 'Home' })
  const { orders, requests, serverTime: now } = state
  const active = orders.filter((o) => !closed(o))
  const waiting = needsAction(state).length
  const tools = menu[page].slice(1)
  function show(page, tool = menu[page][1], target = null) {
    go({ page, tool, target })
    scrollTo(0, 0)
  }
  // The number also shows in the browser tab.
  useEffect(() => {
    const title = document.title
    if (waiting) document.title = '(' + waiting + ') ' + title
    return () => {
      document.title = title
    }
  }, [waiting])
  return (
    <div className="ops ops-admin">
      <nav className="ops-nav" aria-label="Main">
        {Object.entries(menu).map(([name, [Icon]]) => (
          <button
            key={name}
            aria-current={page === name ? 'page' : undefined}
            onClick={() => show(name)}
          >
            <Icon size={21} />
            {name}
            {name === 'Bookings' && waiting > 0 && (
              <b className="unread" aria-label={waiting + ' need action'}>
                {waiting}
              </b>
            )}
          </button>
        ))}
      </nav>
      <div className="ops-content">
        <div className="ops-header">
          <h1>{page === 'Home' ? 'Today' : page}</h1>
          <button className="link" onClick={refresh} aria-label="Refresh orders">
            <RefreshCw size={15} />
            {stamp(now)} PHT
          </button>
        </div>
        {error && (
          <p role="alert" className="warning">
            <b>{error}</b> These numbers are from {stamp(now)}.
          </p>
        )}
        <SystemStatus times={page === 'Settings'} />
        {tools.length > 0 && (
          <div className="choices" role="group" aria-label={page}>
            {tools.map((name) => (
              <button
                key={name}
                className="soft"
                aria-pressed={tool === name}
                onClick={() => show(page, name)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {page === 'Home' && (
          <AdminHome state={state} show={show} openBooking={(id) => show('Bookings', null, id)} />
        )}
        {page === 'Bookings' && (
          <Bookings
            state={state}
            refresh={refresh}
            selected={target}
            select={(target) => go({ page, target })}
          />
        )}
        {tool === 'Remittance' && (
          <Remittance riderId={target} pick={(target) => go({ page, tool, target })} />
        )}
        {tool === 'Revenue' && <Revenue orders={[...orders, ...requests.map(asOrder)]} now={now} />}
        {tool === 'Trial report' && <Trial requests={requests} now={now} />}
        {tool === 'Riders' && <Riders />}
        {tool === 'Customers' && <Customers requests={requests} />}
        {tool === 'Service' && <Service service={state.service} refresh={refresh} />}
        {tool === 'Fees' && <Fees settings={state.settings} refresh={refresh} />}
        {tool === 'Zones' && <ZoneEditor settings={state.settings} />}
        {tool === 'Alerts' && <AlertSettings />}
        {tool === 'Old orders' && (
          <>
            <Queue title="Active orders" orders={active} admin now={now} refresh={refresh} />
            <section className="stack">
              <h2>Order history</h2>
              <History orders={orders.filter(closed)} admin />
            </section>
          </>
        )}
        {tool === 'Old menu' && <Menu menu={state.menu} refresh={refresh} />}
      </div>
    </div>
  )
}
