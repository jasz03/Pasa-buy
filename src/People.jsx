import React, { useEffect, useState } from 'react'
import { Phone } from 'lucide-react'
import { api, Skeleton, stamp } from './ui'

const shownAtOnce = 30

// Accounts of one role, reloaded after every change.
function useAccounts(path, key) {
  const [list, setList] = useState(null)
  const [error, fail] = useState('')
  const load = () =>
    api(path)
      .then((result) => setList(result[key]))
      .catch((e) => fail(e.message))
  useEffect(() => {
    load()
  }, [])
  return { list, error, load }
}

function useAction(after) {
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  async function run(work) {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      await work()
      await after()
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

function Problem({ text }) {
  return text ? (
    <p role="alert" className="warning">
      {text}
    </p>
  ) : null
}

function Call({ phone }) {
  return phone ? (
    <a className="callLink" href={'tel:' + phone}>
      <Phone size={15} /> {phone}
    </a>
  ) : (
    <p>No mobile number yet.</p>
  )
}

function Account({ account: a, words, load, children }) {
  const { busy, error, run } = useAction(load)
  const [asking, setAsking] = useState('')
  const [reset, setReset] = useState(null)
  const remove = (e) => {
    e.preventDefault()
    run(() => post('delete'))
  }
  const post = (action, body = {}) => api('users/' + a.id + '/' + action, body)
  const back = (
    <button type="button" className="link" onClick={() => setAsking('')}>
      Back
    </button>
  )
  return (
    <article className="rule stack" aria-label={a.name}>
      <div className="row">
        <b>{a.name}</b>
        {a.blockedAt && (
          <b className="ops-status" data-status="failed">
            {words.blocked}
          </b>
        )}
      </div>
      <p>{a.email}</p>
      <Call phone={a.phone} />
      {a.sameNumber && (
        <p className="warning">Cannot send requests: a blocked account has the same number.</p>
      )}
      {a.blockedAt && (
        <p>
          {stamp(a.blockedAt)} · {a.blockReason}
        </p>
      )}
      {children}
      {reset && (
        <div className="notice stack" role="status">
          <p>
            Code: <strong>{reset.code}</strong>
          </p>
          <p>
            Tell it to {a.name} by phone. It works once, until {stamp(reset.expires)}. They choose
            “Forgot password?” on the login screen.
          </p>
        </div>
      )}
      {asking === 'reset' && (
        <div className="warning stack">
          <p>
            Call {a.phone || 'the person'} first and make sure you are speaking with {a.name}. Never give
            a code to someone who calls you from another number.
          </p>
          <div className="row">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  setReset(await post('reset-code'))
                  setAsking('')
                })
              }
            >
              I called. Create code
            </button>
            {back}
          </div>
        </div>
      )}
      {asking === 'block' && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            const reason = new FormData(e.currentTarget).get('reason')
            run(async () => {
              await post('block', { reason })
              setAsking('')
            })
          }}
        >
          <p>{words.effect}</p>
          <label>
            Reason, for admins only
            <input name="reason" required maxLength={300} autoFocus />
          </label>
          <div className="row">
            <button className="soft ops-danger" disabled={busy}>
              {words.block} {a.name}
            </button>
            {back}
          </div>
        </form>
      )}
      {asking === 'delete' && (
        <form className="warning stack" onSubmit={remove}>
          <p>
            <b>This cannot be undone.</b> {words.remove}
          </p>
          <label className="ops-check">
            <input type="checkbox" required />
            Delete the account of {a.name} permanently
          </label>
          <div className="row">
            <button className="soft ops-danger" disabled={busy}>
              Delete account
            </button>
            {back}
          </div>
        </form>
      )}
      {!asking && (
        <div className="choices">
          <button className="soft" disabled={busy} onClick={() => setAsking('reset')}>
            Reset password
          </button>
          {a.blockedAt ? (
            <button className="soft" disabled={busy} onClick={() => run(() => post('unblock'))}>
              {words.unblock}
            </button>
          ) : (
            <button className="soft ops-danger" disabled={busy} onClick={() => setAsking('block')}>
              {words.block}
            </button>
          )}
          <button className="soft ops-danger" disabled={busy} onClick={() => setAsking('delete')}>
            Delete
          </button>
        </div>
      )}
      <Problem text={error} />
    </article>
  )
}

function RiderPhone({ rider, load }) {
  const { busy, error, run } = useAction(load)
  return (
    <details>
      <summary>{rider.phone ? 'Change number' : 'Add mobile number'}</summary>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const phone = new FormData(e.currentTarget).get('phone')
          run(() => api('staff/' + rider.id, { phone }, 'PUT'))
        }}
      >
        <label>
          New mobile number
          <input type="tel" name="phone" required maxLength={24} defaultValue={rider.phone} />
        </label>
        <button className="soft" disabled={busy}>
          Save number
        </button>
        <Problem text={error} />
      </form>
    </details>
  )
}

const riderWords = {
  blocked: 'Suspended',
  block: 'Suspend',
  unblock: 'Reactivate',
  effect: 'They are logged out at once and cannot log in. Cash they still owe stays under Remittance.',
  remove:
    'Their number, email and password are removed. Their name stays in bookings and remittances. If they are suspended, their number still cannot register.',
}

export function Riders() {
  const { list, error, load } = useAccounts('staff', 'riders')
  const adding = useAction(load)
  function submit(e) {
    e.preventDefault()
    const form = e.currentTarget
    adding.run(async () => {
      await api('staff', Object.fromEntries(new FormData(form)))
      form.reset()
    })
  }
  return (
    <div className="ops-cols">
      <section className="panel stack">
        <h2>Rider accounts</h2>
        <Problem text={error} />
        {!list && !error && <Skeleton label="Loading riders" />}
        {list?.map((r) => (
          <Account key={r.id} account={r} words={riderWords} load={load}>
            <RiderPhone key={r.phone} rider={r} load={load} />
          </Account>
        ))}
      </section>
      <form className="panel stack" onSubmit={submit}>
        <h2>Add a rider</h2>
        <label>
          Rider name
          <input name="name" required maxLength={80} />
        </label>
        <label>
          Mobile number
          <input type="tel" name="phone" required maxLength={24} placeholder="09XX XXX XXXX" />
        </label>
        <small>Customers see this number after the rider accepts their request.</small>
        <label>
          Email address
          <input type="email" name="email" required autoComplete="off" maxLength={254} />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            minLength={8}
            maxLength={256}
            required
            autoComplete="new-password"
            placeholder="At least 8 characters"
          />
        </label>
        <Problem text={adding.error} />
        <button className="primary" disabled={adding.busy || !list}>
          Create rider
        </button>
      </form>
    </div>
  )
}

const customerWords = {
  blocked: 'Blocked',
  block: 'Block',
  unblock: 'Unblock',
  effect:
    'They can still log in and finish a booking in progress, but cannot send new requests. Other accounts with the same number are stopped too.',
  remove:
    'Their name, number, email and password are removed now. Booking details and photos are removed too, or as soon as the booking is remitted. Items and money records stay. If they are blocked, their number still cannot register.',
}
const results = { completed: 'Completed', cancelled: 'Cancelled', failed: 'Delivery failed' }
const digits = (text) => text.replace(/\D/g, '')

export function Customers({ requests }) {
  const { list, error, load } = useAccounts('customers', 'customers')
  const [search, setSearch] = useState('')
  const [blockedOnly, setBlockedOnly] = useState(false)
  const words = search.trim().toLowerCase()
  const number = digits(words)
  const found = (list ?? []).filter(
    (c) =>
      (!blockedOnly || c.blockedAt || c.sameNumber) &&
      ((c.name + ' ' + c.email).toLowerCase().includes(words) ||
        (number.length > 2 && digits(c.phone).includes(number)))
  )
  return (
    <section className="panel stack">
      <h2>
        Customers <small>({found.length})</small>
      </h2>
      <p>
        After 2 failed deliveries that were the customer’s fault, the account is blocked automatically.
      </p>
      <label>
        Search name, email or mobile number
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <label className="ops-check">
        <input
          type="checkbox"
          checked={blockedOnly}
          onChange={(e) => setBlockedOnly(e.target.checked)}
        />
        Blocked only
      </label>
      <Problem text={error} />
      {!list && !error && <Skeleton label="Loading customers" />}
      {list && !found.length && <p>No matching customers.</p>}
      {found.slice(0, shownAtOnce).map((c) => {
        const bookings = requests.filter((r) => r.customerId === c.id)
        const count = (status) => bookings.filter((r) => r.status === status).length
        return (
          <Account key={c.id} account={c} words={customerWords} load={load}>
            <p>
              Bookings: {bookings.length} · Completed: {count('completed')} · Failed: {count('failed')}
            </p>
            {bookings.length > 0 && (
              <details>
                <summary>Past bookings</summary>
                {bookings.map((r) => (
                  <p key={r.id}>
                    {r.reference} · {stamp(r.createdAt)} · {results[r.status] ?? 'In progress'}
                    {r.failure?.note && ' · ' + r.failure.note}
                  </p>
                ))}
              </details>
            )}
          </Account>
        )
      })}
      {found.length > shownAtOnce && <p>Showing the first {shownAtOnce}. Search to find the others.</p>}
    </section>
  )
}
