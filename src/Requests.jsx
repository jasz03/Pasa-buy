import React, { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Bike,
  ChevronRight,
  ClipboardList,
  MapPin,
  MessageCircle,
  Phone,
  Store,
} from 'lucide-react'
import { Modal, money, stamp, Unread, useWide } from './ui'
import { AlertSettings } from './Alerts'
import { MapView } from './Map'
import { locationText, tripPins, trackable, useRiderLocation } from './Tracking'
import { Chat, FeeLines, ItemsList, PricedList, Receipt, statusText, Steps } from './RequestParts'
import { ChangeList, PhotoStrip } from './MenuPhotos'
import { DetailsRemoved, ReportProblem } from './Support'
import { minutesInStep, waitText } from '../shared/attention'

export const isActive = (r) => !['completed', 'cancelled', 'failed'].includes(r.status)

const titles = {
  open: 'Finding a rider',
  claimed: 'Your rider is checking the list',
  approval: 'Is this list correct?',
  confirmed: 'Your rider is buying',
  purchased: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'Cancelled',
  failed: 'Delivery failed',
}

function Decision({ request: r, act, busy, edit }) {
  const [changing, setChanging] = useState(false)
  const { proposal } = r
  return (
    <>
      <PricedList list={proposal} request={r} foodLabel="Food, up to" />
      <FeeLines
        request={r}
        extras={proposal.extras}
        total={proposal.total}
        totalLabel="Most you will pay in cash"
      />
      <p>The rider buys only after you agree. You pay the actual receipt amount on delivery.</p>
      {changing ? (
        <form
          className="stickyBar stack"
          onSubmit={(e) => {
            e.preventDefault()
            const reason = new FormData(e.currentTarget).get('reason')
            act('return', { proposalId: proposal.id, reason })
          }}
        >
          <label>
            What should the rider change?
            <input name="reason" required maxLength={300} autoFocus />
          </label>
          <button className="primary" disabled={busy}>
            Send back to rider
          </button>
          <button type="button" className="soft" onClick={() => setChanging(false)}>
            Back
          </button>
        </form>
      ) : (
        <div className="stickyBar stack">
          <div className="row shortTotal" aria-hidden="true">
            <span>Most you will pay</span>
            <b>{money(proposal.total)}</b>
          </div>
          <button
            className="primary"
            disabled={busy}
            onClick={() => act('approve', { proposalId: proposal.id })}
          >
            Yes, buy this list
          </button>
          <div className="pair">
            <button className="soft" disabled={busy} onClick={edit}>
              Change my list
            </button>
            <button className="soft" disabled={busy} onClick={() => setChanging(true)}>
              Ask for changes
            </button>
          </div>
        </div>
      )}
    </>
  )
}

function AskCancel({ request: r, act, busy }) {
  const [asking, setAsking] = useState(false)
  const last = r.cancelAsks?.at(-1)
  if (r.cancelAsk)
    return (
      <p className="notice" role="status">
        You asked to cancel. Please wait for the admin’s answer.
      </p>
    )
  return (
    <>
      {isActive(r) && last?.reply && (
        <p className="notice">Your booking was not cancelled: {last.reply}</p>
      )}
      {['claimed', 'approval', 'confirmed'].includes(r.status) &&
        (asking ? (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const reason = new FormData(e.currentTarget).get('reason')
              act('ask-cancel', { reason }).then((done) => done && setAsking(false))
            }}
          >
            <label>
              Why do you want to cancel?
              <input name="reason" required maxLength={300} autoFocus />
            </label>
            <small>The admin decides. You cannot cancel once the food is bought.</small>
            <div className="row">
              <button className="soft" disabled={busy}>
                Send to admin
              </button>
              <button type="button" className="link" onClick={() => setAsking(false)}>
                Back
              </button>
            </div>
          </form>
        ) : (
          <button className="soft" disabled={busy} onClick={() => setAsking(true)}>
            Ask to cancel
          </button>
        ))}
    </>
  )
}

// What happened to the customer's own change of the list.
function ListChange({ request: r }) {
  const last = r.listAsks?.at(-1)
  if (r.status === 'confirmed' && r.listAsk)
    return (
      <div className="notice" role="status">
        <p>You asked to change the list to this. Your rider first checks if the food is already paid.</p>
        <ItemsList items={r.listAsk.items} />
      </div>
    )
  if (r.status === 'confirmed' && last?.decision === 'paid' && last.agreedId === r.agreed.id)
    return (
      <p className="notice">
        Your rider already paid for the food, so your list was not changed. Your agreed list stays.
      </p>
    )
  if (r.status === 'claimed' && r.wanted)
    return (
      <p className="notice" role="status">
        You sent a changed list. Your rider checks it and sends you the prices.
      </p>
    )
  return null
}

function RiderRow({ request: r, chat }) {
  return (
    <div className="lineRow">
      <Bike size={22} />
      <span>
        <small>Your rider</small>
        <b>{r.riderName}</b>
        {r.riderPhone && <small>{r.riderPhone}</small>}
      </span>
      {r.riderPhone && (
        <a className="soft" href={'tel:' + r.riderPhone} aria-label={'Call ' + r.riderName}>
          <Phone size={18} />
        </a>
      )}
      <button type="button" className="soft" onClick={chat}>
        <MessageCircle size={18} /> Chat
        <Unread count={r.unread} />
      </button>
    </div>
  )
}

function Booking({ request: r, user, act, busy, now, limit, error, back }) {
  const wide = useWide()
  const [chat, setChat] = useState(false)
  const [editing, setEditing] = useState(false)
  const [hiddenUntil, setHiddenUntil] = useState(0)
  const location = useRiderLocation(r.id, trackable(r))
  const position = trackable(r) && location?.position
  const priced = r.purchase ?? r.agreed
  const waited = minutesInStep(r, now)
  // "Keep waiting" hides the question for the same time again.
  const noRider = r.status === 'open' && waited >= Math.max(limit, hiddenUntil)
  // The rider's answer to the last change is final: the food is paid.
  const paid = r.listAsks?.at(-1)?.decision === 'paid' && r.listAsks.at(-1).agreedId === r.agreed?.id
  const editable = ['claimed', 'approval', 'confirmed'].includes(r.status) && !paid
  const list = (
    <div className="stack">
      {priced ? (
        <>
          <PricedList
            list={priced}
            request={r}
            foodLabel={r.purchase ? 'Food · actual receipt total' : 'Food, up to'}
          />
          {!r.failure && (
            <FeeLines
              request={r}
              total={r.total ?? priced.total}
              totalLabel={
                r.status === 'completed'
                  ? 'You paid in cash'
                  : r.purchase
                    ? 'Total · Cash on delivery'
                    : 'Most you will pay in cash'
              }
            />
          )}
        </>
      ) : (
        <>
          <ItemsList items={(r.wanted ?? r.request).items} />
          <FeeLines request={r} total={r.fee} totalLabel="Delivery fee" />
        </>
      )}
      {r.purchase && <Receipt request={r} />}
    </div>
  )
  return (
    <article className="booking" data-map={!!position} aria-label={'Request ' + r.reference}>
      {position && (
        <section className="bookingMap" aria-label="Rider location">
          <MapView pins={tripPins(r)} live={position} />
        </section>
      )}
      <div className="bookingBody stack">
        <button type="button" className="link backLink" onClick={back}>
          <ArrowLeft size={20} /> All requests
        </button>
        <Steps status={r.status} />
        <div>
          <h1>{noRider ? 'No rider yet' : titles[r.status]}</h1>
          <small>
            {r.reference} · {stamp(r.completedAt ?? r.cancelledAt ?? r.failure?.at ?? r.createdAt)}
          </small>
          {trackable(r) && location && (position || r.status === 'purchased') && (
            <small className={location.failed || position?.seconds > 60 ? 'late' : ''} role="status">
              {locationText(location)}
            </small>
          )}
        </div>
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
        {r.status === 'open' &&
          (noRider ? (
            <>
              <p role="status">
                We have been looking for {waitText(waited)}. You can keep waiting, or cancel for free.
              </p>
              <button className="primary" onClick={() => setHiddenUntil(waited + limit)}>
                Keep waiting
              </button>
            </>
          ) : (
            <p>Your request is open to riders. You can cancel for free until one accepts.</p>
          ))}
        {r.failure && (
          <p className="warning">
            The rider could not finish this delivery, so the booking is closed. You were not charged.
          </p>
        )}
        {r.cancelReason && <p className="warning">Cancelled: {r.cancelReason}</p>}
        {r.riderId && (
          <div className="lines">
            <RiderRow request={r} chat={() => setChat(true)} />
          </div>
        )}
        {r.menuPhotos?.length > 0 && (
          <section className="stack" aria-label="Menu from your rider">
            <b>Photos of the store’s menu</b>
            <PhotoStrip request={r} ids={r.menuPhotos} />
            <small>Tap a photo to zoom in. Then change your list if you like.</small>
          </section>
        )}
        <ListChange request={r} />
        {r.status === 'approval' ? (
          <Decision
            request={r}
            act={act}
            busy={busy}
            edit={() => setEditing(true)}
            key={r.proposal.id}
          />
        ) : r.status === 'purchased' && !wide ? (
          <>
            <div className="row payNow">
              <span>Pay in cash</span>
              <b>{money(r.total)}</b>
            </div>
            <details>
              <summary>List, receipt and fees</summary>
              {list}
            </details>
          </>
        ) : (
          list
        )}
        {editable && r.status !== 'approval' && (
          <button className="soft" disabled={busy} onClick={() => setEditing(true)}>
            Change my list
          </button>
        )}
        {isActive(r) && <AlertSettings compact />}
        <div className="lines">
          {r.store && (
            <div className="lineRow">
              <Store size={22} />
              <span>
                <small>Buy from</small>
                <b>{r.store.name}</b>
                {r.store.address && <small>{r.store.address}</small>}
              </span>
            </div>
          )}
          {!r.erasedAt && (
            <div className="lineRow">
              <MapPin size={22} className="toPin" />
              <span>
                <small>Deliver to</small>
                <b>{r.address}</b>
                {r.notes && <small>{r.notes}</small>}
              </span>
            </div>
          )}
        </div>
        <DetailsRemoved request={r} />
        <details hidden={!!r.erasedAt}>
          <summary>Your original request</summary>
          <div className="stack">
            {r.request.text && <pre className="originalRequest">{r.request.text}</pre>}
            {(priced || r.wanted) && <ItemsList items={r.request.items} />}
            {r.request.instructions && (
              <div className="notice">
                <b>Instructions</b>
                <p>{r.request.instructions}</p>
              </div>
            )}
          </div>
        </details>
        {r.status === 'open' && (
          <button className="soft" disabled={busy} onClick={() => act('cancel')}>
            Cancel request
          </button>
        )}
        <AskCancel request={r} act={act} busy={busy} />
        <ReportProblem request={r} act={act} busy={busy} />
      </div>
      {editing && editable && (
        <ChangeList {...{ act, busy, error }} request={r} close={() => setEditing(false)} />
      )}
      {chat && (
        <Modal title={'Chat with ' + r.riderName} size="screen" close={() => setChat(false)}>
          <Chat request={r} user={user} />
        </Modal>
      )}
    </article>
  )
}

export default function Requests({ state, busy, error, act, home }) {
  const { user, requests, serverTime: now } = state
  // The booking in progress opens first, and stays open when it ends.
  const [picked, pick] = useState(() => requests.find(isActive)?.id)
  const booking = requests.find((r) => r.id === picked)
  useEffect(() => {
    scrollTo(0, 0)
  }, [picked])
  if (booking)
    return (
      <Booking
        key={booking.id}
        request={booking}
        act={(action, body) => act(booking, action, body)}
        limit={state.settings.limits.unclaimed}
        back={() => pick(null)}
        {...{ user, busy, now, error }}
      />
    )
  return (
    <section className="wrap requestList stack" aria-label="My requests">
      <h1>My requests</h1>
      {requests.length ? (
        <div className="lines">
          {requests.map((r) => (
            <button key={r.id} type="button" className="lineRow" onClick={() => pick(r.id)}>
              <span>
                <b>{r.store?.name ?? r.reference}</b>
                <small>{r.reference}</small>
                <small>
                  {stamp(r.createdAt)} · {statusText[r.status]}
                  {r.reports &&
                    (r.reports.at(-1).closedAt ? ' · Problem answered' : ' · Problem reported')}
                </small>
              </span>
              <Unread count={r.unread} />
              <b>
                {r.failure ? 'Not paid' : r.total == null ? money(r.fee) + ' delivery' : money(r.total)}
              </b>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
      ) : (
        <div className="emptyState">
          <ClipboardList size={40} />
          <h2>No requests yet</h2>
          <p>Your current and past requests appear here.</p>
          <button className="primary" onClick={home}>
            Make a request
          </button>
        </div>
      )}
    </section>
  )
}
