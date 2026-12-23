import React, { useState } from 'react'
import {
  CircleCheck,
  CircleX,
  Hourglass,
  MessageCircleWarning,
  PackageX,
  UserRoundX,
} from 'lucide-react'
import { money } from './ui'
import { AlertSettings } from './Alerts'
import { BookingRow, RiderList } from './Bookings'
import { isSearch, needsAction, waitedFor } from './Incidents'
import { moneyVersion, riderBalances, useRemittances } from './Remittance'
import { trackable } from './Tracking'
import { closed as orderClosed } from './OpsOrders'
import { attentionKinds, waitText } from '../shared/attention'
import { day } from '../shared/earnings'

const icons = { report: MessageCircleWarning, failed: PackageX, cancel: CircleX, stuck: Hourglass }

function Urgent({ item: [r, reasons], now, open, first }) {
  const [{ kind, detail }, ...others] = reasons
  const Icon = icons[kind] ?? UserRoundX
  return (
    <li>
      <span className="tile" data-tone="warn">
        <Icon size={20} />
      </span>
      <span className="place">
        <b>{attentionKinds[kind][0]}</b>
        {detail && <span>{detail}</span>}
        <small>
          {r.reference} · {r.area}
        </small>
        <small>Waiting {waitText(waitedFor(r, kind, now))}</small>
        {others
          .filter((x) => !(isSearch(kind) && isSearch(x.kind)))
          .map((x) => (
            <small key={x.kind}>Also: {attentionKinds[x.kind][0]}</small>
          ))}
      </span>
      <button
        className={first ? 'primary' : 'soft'}
        aria-label={'Open ' + r.reference}
        onClick={() => open(r.id)}
      >
        Open
      </button>
    </li>
  )
}

const Stat = ({ name, value, hint, ...props }) => (
  <div className="panel" {...props}>
    <span>{name}</span>
    <strong>{value}</strong>
    <small>{hint}</small>
  </div>
)
const count = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

export default function AdminHome({ state, openBooking, show }) {
  const [all, showAll] = useState(false)
  const { requests, riders, orders, serverTime: now } = state
  const { data, error } = useRemittances(moneyVersion(requests))
  const urgent = needsAction(state)
  const going = requests.filter(trackable)
  const searching = requests.filter((r) => r.status === 'open').length
  const online = riders.filter((x) => x.online)
  const oldOrders = orders.filter((o) => !orderClosed(o)).length
  const accounts = data ? riderBalances(data) : []
  const holding = accounts.filter((x) => x.due > 0).sort((a, b) => b.due - a.due)
  const owed = accounts.filter((x) => x.due < 0)
  const total = holding.reduce((sum, x) => sum + x.due, 0)
  return (
    <>
      <div className="homeCols">
        <div className="stats">
          <Stat
            name="Needs action"
            value={urgent.length}
            hint={
              urgent.length
                ? 'Oldest: ' + waitText(waitedFor(urgent[0][0], urgent[0][1][0].kind, now))
                : 'Nothing waiting'
            }
            data-tone={urgent.length ? 'warn' : undefined}
          />
          <Stat
            name="In progress"
            value={going.length}
            hint={searching ? searching + ' more waiting for a rider' : 'None waiting for a rider'}
          />
          <Stat
            name="Riders online"
            value={online.length + ' of ' + riders.length}
            hint={online.filter((x) => x.free).length + ' free now'}
          />
          <Stat
            name="Cash to remit"
            value={data ? money(total) : '…'}
            hint={'From ' + count(holding.length, 'rider')}
          />
        </div>
        <section className="panel stack homeUrgent" aria-label="Needs action">
          <h2>
            Needs action <small role="status">({urgent.length})</small>
          </h2>
          {!urgent.length && (
            <p className="allGood">
              <CircleCheck size={20} /> Nothing needs action now.
            </p>
          )}
          <ul className="plainList">
            {urgent.slice(0, all ? undefined : 5).map((item, i) => (
              <Urgent key={item[0].id} item={item} now={now} open={openBooking} first={!i} />
            ))}
          </ul>
          {urgent.length > 5 && (
            <button className="link" aria-expanded={all} onClick={() => showAll(!all)}>
              {all ? 'Show fewer' : 'Show all ' + urgent.length}
            </button>
          )}
        </section>
        <section className="panel homeGoing" aria-label="In progress">
          <h2>In progress</h2>
          {!going.length && <p>Nothing in progress.</p>}
          {going.map((r) => (
            <BookingRow key={r.id} request={r} now={now} open={openBooking} />
          ))}
          {oldOrders > 0 && (
            <button className="link" onClick={() => show('Settings', 'Old orders')}>
              {count(oldOrders, 'old menu order')} still open
            </button>
          )}
        </section>
        <div className="homeSide">
          <section className="panel" aria-label="Riders">
            <h2>Riders</h2>
            <RiderList riders={riders} requests={requests} />
          </section>
          <section className="panel" aria-label="Cash to remit">
            <h2>Cash to remit</h2>
            {error && <p className="warning">{error}</p>}
            {data && !holding.length && !owed.length && <p>No cash to remit.</p>}
            <ul className="plainList">
              {[...holding, ...owed].map((x) => (
                <li key={x.riderId}>
                  <span className="place">
                    <b>{x.name}</b>
                    <small>
                      {x.due < 0
                        ? 'PASA-BUY owes this rider'
                        : x.pending.length
                          ? count(x.pending.length, 'booking')
                          : 'Earlier shortage'}
                    </small>
                    {x.due > 0 && x.pending.length > 0 && <small>Oldest: {age(x.pending, now)}</small>}
                  </span>
                  <b>{money(Math.abs(x.due))}</b>
                  <button
                    className="soft"
                    aria-label={'Record cash for ' + x.name}
                    onClick={() => show('Money', 'Remittance', x.riderId)}
                  >
                    Record
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      <AlertSettings compact />
    </>
  )
}

function age(bookings, now) {
  const first = day(Math.min(...bookings.map((b) => b.completedAt)))
  const days = (Date.parse(day(now)) - Date.parse(first)) / 86400000
  return days ? count(days, 'day') : 'today'
}
