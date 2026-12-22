import React, { useEffect, useRef, useState } from 'react'
import { Navigation } from 'lucide-react'
import { api } from './ui'
import { MapView } from './Map'
import { progress } from '../shared/route'

const distanceText = (m) => (m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km')
const minutes = (s) => Math.max(1, Math.round(s / 60)) + ' min'
const remembered = (id) => {
  try {
    return sessionStorage.getItem('trip') === id
  } catch {
    return false
  }
}
export const trackable = (r) => ['claimed', 'approval', 'confirmed', 'purchased'].includes(r.status)

// The rider's screen: to the store, then to the customer once the purchase is recorded.
export function RiderNavigation({ request: r }) {
  const toCustomer = r.status === 'purchased'
  const target = toCustomer ? r.pin : r.store?.pin
  const [started, setStarted] = useState(() => remembered(r.id)),
    [attempt, setAttempt] = useState(0),
    [position, setPosition] = useState(null),
    [gps, setGps] = useState(''),
    [offline, setOffline] = useState(false),
    [blocked, setBlocked] = useState(false),
    [reply, setReply] = useState(null)
  // A reply for the earlier destination is ignored.
  const key = target && target.lat + ',' + target.lng
  const current = reply?.key === key ? reply : null
  const route = current?.line ? current : null
  const sentAt = useRef(0),
    askedAt = useRef(0),
    asking = useRef(0),
    offCount = useRef(0)

  useEffect(() => {
    if (!started) return
    if (!navigator.geolocation || !window.isSecureContext) {
      setGps('Location needs HTTPS. Use Open in Google Maps for now.')
      return
    }
    const id = navigator.geolocation.watchPosition(
      ({ coords: c }) => {
        setGps(c.accuracy > 100 ? 'Weak GPS signal. Your position may be wrong.' : '')
        setPosition({ lat: c.latitude, lng: c.longitude, accuracy: c.accuracy })
      },
      (e) => {
        setBlocked(e.code === e.PERMISSION_DENIED)
        setGps(
          e.code === e.PERMISSION_DENIED
            ? 'Location is blocked. Allow it for this site in your browser settings, then tap Try again.'
            : 'No GPS signal. Showing your last position. Move to an open area.'
        )
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    )
    // Phones may refuse to keep the screen on, for example on low battery.
    let lock
    const stayOn = () => {
      if (document.visibilityState === 'visible')
        navigator.wakeLock?.request('screen').then(
          (x) => (lock = x),
          () => {}
        )
    }
    stayOn()
    document.addEventListener('visibilitychange', stayOn)
    return () => {
      navigator.geolocation.clearWatch(id)
      document.removeEventListener('visibilitychange', stayOn)
      lock?.release()
    }
  }, [started, attempt])

  // A new destination needs a new route at once.
  useEffect(() => {
    askedAt.current = 0
    offCount.current = 0
    asking.current++
  }, [key])

  useEffect(() => {
    if (!position || !target) return
    if (Date.now() - sentAt.current > 5000) {
      sentAt.current = Date.now()
      api('requests/' + r.id + '/location', position).then(
        () => setOffline(false),
        () => setOffline(true)
      )
    }
    if (route) {
      const lost = progress(route.line, position).off > 50 + Math.min(position.accuracy, 100)
      offCount.current = lost ? offCount.current + 1 : 0
    }
    // Two fixes off the route, and at least 30 seconds between requests, to protect the free limit.
    if ((route && offCount.current < 2) || Date.now() - askedAt.current < 30000) return
    askedAt.current = Date.now()
    const id = ++asking.current
    api('requests/' + r.id + '/route', { lat: position.lat, lng: position.lng })
      .catch(() => ({ problem: 'No connection. The route will load when your signal returns.' }))
      .then((found) => {
        if (id !== asking.current) return
        // Keep showing the old route when a new one could not be loaded.
        if (found.problem)
          return setReply((old) => ({ ...(old?.key === key && old), key, problem: found.problem }))
        offCount.current = 0
        setReply({ ...found, key })
      })
  }, [position, key])

  if (!target) return null
  const name = toCustomer ? r.customerName : r.store.name
  const now = route && position && progress(route.line, position)
  const start = () => {
    try {
      sessionStorage.setItem('trip', r.id)
    } catch {
      /* Navigation still works; it only has to be started again after a reload. */
    }
    setGps('')
    setBlocked(false)
    setStarted(true)
    setAttempt(attempt + 1)
  }
  return (
    <section className="stack rule" aria-label="Navigation">
      <h3>
        {toCustomer ? 'Go to the customer: ' : 'Go to the store: '}
        {name}
      </h3>
      {started && (
        <>
          {now &&
            (now.left < 40 ? (
              <b role="status">You have arrived.</b>
            ) : (
              <div className="row">
                <b>{distanceText(now.left)}</b>
                <span>About {minutes((route.time * now.left) / (now.total || 1))}</span>
              </div>
            ))}
          <MapView
            pins={[
              { pin: target, label: (toCustomer ? 'Customer: ' : 'Store: ') + name, store: !toCustomer },
            ]}
            line={route?.line}
            live={position}
          />
          {!position && !gps && <p role="status">Finding your location…</p>}
          {gps && (
            <p role="alert" className="warning">
              {gps}
            </p>
          )}
          {current?.problem && (
            <p role="alert" className="warning">
              {current.problem}
            </p>
          )}
          {offline && <p role="status">No connection. The customer sees your last sent position.</p>}
        </>
      )}
      {(!started || (gps && (!position || blocked))) && (
        <button type="button" className="primary" onClick={start}>
          {started ? 'Try again' : 'Start navigation'}
        </button>
      )}
      <a
        className="soft mapsLink"
        href={
          'https://www.google.com/maps/dir/?api=1&dir_action=navigate&destination=' +
          target.lat +
          ',' +
          target.lng
        }
        target="_blank"
        rel="noreferrer"
      >
        <Navigation size={15} /> Open in Google Maps
      </a>
      <small>
        While navigation is on, the customer and admin see your location until this booking ends. It
        pauses when this page is closed, hidden or your screen is off.
      </small>
    </section>
  )
}

// What the customer and admins see during a trip.
export function RiderLocation({ request: r }) {
  const [state, setState] = useState(null)
  useEffect(() => {
    let active = true
    const load = () => {
      if (document.visibilityState !== 'visible') return
      api('requests/' + r.id + '/location').then(
        (x) => active && setState(x),
        () => active && setState((old) => ({ position: old?.position ?? null, failed: true }))
      )
    }
    load()
    const id = setInterval(load, 10000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [r.id])
  const position = state?.position
  if (!state) return null
  return (
    <section className="stack rule" aria-label="Rider location">
      <h3>Where your rider is</h3>
      {position ? (
        <>
          <MapView
            pins={[
              ...(r.store ? [{ pin: r.store.pin, label: 'Store: ' + r.store.name, store: true }] : []),
              { pin: r.pin, label: 'Deliver: ' + r.address },
            ]}
            live={position}
          />
          <small role="status">
            {state.failed
              ? 'Cannot update right now. This is the last known position.'
              : position.seconds > 60
                ? 'Last seen ' + minutes(position.seconds) + ' ago. The rider may have a weak signal.'
                : 'Updated just now.'}
          </small>
        </>
      ) : (
        <small role="status">
          {state.failed
            ? 'The rider’s location is unavailable right now.'
            : 'The rider is not sharing a location yet.'}
        </small>
      )}
    </section>
  )
}
