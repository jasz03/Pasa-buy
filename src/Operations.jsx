import React, { useEffect, useState } from 'react'
import {
  Bike,
  ChartNoAxesCombined,
  ClipboardList,
  Download,
  HandCoins,
  MapPinned,
  RefreshCw,
  ShoppingBag,
  SlidersHorizontal,
  Users,
  Utensils,
  Clock,
  MessageCircleWarning,
} from 'lucide-react'
import { api, money, stamp } from './ui'
import { ZoneEditor } from './Map'
import { closed, History, Queue } from './OpsOrders'
import { Fees, Service, Menu } from './OpsSettings'
import { Customers, Riders } from './People'
import { asOrder, Requests } from './OpsRequests'
import Remittance from './Remittance'
import SystemStatus from './SystemStatus'
import { Attention } from './Incidents'
import { AlertSettings } from './Alerts'
import { Reports } from './Reports'
import Rider from './Rider'
import { day } from '../shared/earnings'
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
    <div className="ops-totals panel">
      {entries.map(([title, value, hint]) => (
        <div key={title}>
          <b>{title}</b>
          <strong>{money(value)}</strong>
          <small>{hint}</small>
        </div>
      ))}
    </div>
  )
}

function Revenue({ orders, now }) {
  const [range, setRange] = useState('all')
  const [from, setFrom] = useState(day(now))
  const [to, setTo] = useState(day(now))
  const start =
    range === 'all' ? '' : range === 'custom' ? from : day(now - (Number(range) - 1) * 86400000)
  const end = range === 'custom' ? to : day(now)
  const invalidRange = range === 'custom' && (!from || !to || to < from)
  const completed = (invalidRange ? [] : orders)
    .filter((o) => o.status === 'completed' && day(o.completedAt) >= start && day(o.completedAt) <= end)
    .sort((a, b) => b.completedAt - a.completedAt)
  const sum = totals(completed)
  const inRange = (time) => !invalidRange && day(time) >= start && day(time) <= end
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
          <button className="soft" disabled={!completed.length} onClick={() => exportReport(completed)}>
            <Download size={17} /> Export CSV
          </button>
        </div>
      </div>
      {invalidRange && <p className="warning">Choose a valid start and end date.</p>}
      <Metrics
        entries={[
          ['Platform revenue', sum.platform, 'Share of delivery charges'],
          ['Rider pay', sum.riderPay, 'Excludes food recovery'],
          ['Food recovery', sum.food, 'Personal advances repaid'],
          ['Net COD collected', sum.total, 'Cash received less change'],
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

const tabs = [
  ['Requests', ShoppingBag],
  ['Reports', MessageCircleWarning],
  ['Remittance', HandCoins],
  ['Revenue', ChartNoAxesCombined],
  ['Orders', ClipboardList],
  ['Service', Clock],
  ['Fees', SlidersHorizontal],
  ['Zones', MapPinned],
  ['Menu', Utensils],
  ['Riders', Bike],
  ['Customers', Users],
]

export default function Operations({ state, refresh, open }) {
  return state.user.role === 'admin' ? (
    <Admin state={state} refresh={refresh} />
  ) : (
    <Rider state={state} refresh={refresh} open={open} />
  )
}

function Admin({ state, refresh }) {
  const [tab, setTab] = useState('Requests'),
    [target, setTarget] = useState(null)
  // From a warning straight to that booking.
  useEffect(() => {
    if (!target) return
    const card = document.getElementById(target.id)
    card?.scrollIntoView({ block: 'start' })
    card?.focus({ preventScroll: true })
  }, [target])
  const { user, orders, requests, serverTime: now } = state
  const active = orders.filter((o) => !closed(o))
  return (
    <div className="ops ops-admin">
      <div className="ops-header">
        <h1>Admin dashboard</h1>
        <button className="link" onClick={refresh} aria-label="Refresh orders">
          <RefreshCw size={15} />
          {stamp(now)} PHT
        </button>
      </div>
      <nav className="ops-nav" aria-label="Admin tools">
        {tabs.map(([name, Icon]) => (
          <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
            <Icon size={17} />
            {name}
          </button>
        ))}
      </nav>
      <div className="ops-content">
        <Attention
          state={state}
          open={(id, name) => {
            setTab(name)
            setTarget({ id: name + '-' + id })
          }}
        />
        <SystemStatus />
        <AlertSettings compact />
        {tab === 'Requests' && (
          <Requests requests={requests} user={user} refresh={refresh} riders={state.riders} />
        )}
        {tab === 'Reports' && (
          <Reports requests={requests} user={user} refresh={refresh} riders={state.riders} />
        )}
        {tab === 'Service' && <Service service={state.service} refresh={refresh} />}
        {tab === 'Remittance' && <Remittance />}
        {tab === 'Revenue' && <Revenue orders={[...orders, ...requests.map(asOrder)]} now={now} />}
        {tab === 'Orders' && (
          <>
            <Queue title="Active orders" orders={active} admin now={now} refresh={refresh} />
            <section className="stack">
              <h2>Order history</h2>
              <History orders={orders.filter(closed)} admin />
            </section>
          </>
        )}
        {tab === 'Zones' && <ZoneEditor settings={state.settings} />}
        {tab === 'Fees' && <Fees settings={state.settings} refresh={refresh} />}
        {tab === 'Menu' && <Menu menu={state.menu} refresh={refresh} />}
        {tab === 'Riders' && <Riders />}
        {tab === 'Customers' && <Customers requests={requests} />}
      </div>
    </div>
  )
}
