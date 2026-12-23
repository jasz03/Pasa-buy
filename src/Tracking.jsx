import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CornerUpLeft,
  CornerUpRight,
  MapPin,
  Navigation,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { api } from './ui'
import { MapView } from './Map'
import { Problem } from './OpsRequests'
import { arriveWithin, cue, nextTurn, progress, turnText } from '../shared/route'
import { poll } from './net'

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

const turnIcon = (type) =>
  type.startsWith('DestinationReached')
    ? MapPin
    : /(slight|keep|exit|merge|ramp).*left/i.test(type)
      ? ArrowUpLeft
      : /(slight|keep|exit|merge|ramp).*right/i.test(type)
        ? ArrowUpRight
        : /left/i.test(type)
          ? CornerUpLeft
          : /right/i.test(type)
            ? CornerUpRight
            : ArrowUp

// Spoken directions from the phone itself. The choice stays on the phone.
const speech = window.speechSynthesis
function useVoice() {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem('voice') !== 'off'
    } catch {
      return true
    }
  })
  const [problem, setProblem] = useState(speech ? '' : 'none')
  function speak(text) {
    if (!speech || !text) return
    // After a reload browsers block speech until the page is touched.
    if (navigator.userActivation?.hasBeenActive === false) return setProblem('blocked')
    const words = new SpeechSynthesisUtterance(text)
    words.lang = 'en-US'
    words.onstart = () => setProblem('')
    words.onerror = (e) => {
      if (e.error === 'not-allowed') setProblem('blocked')
      else if (/unavailable|synthesis-failed/.test(e.error)) setProblem('none')
    }
    speech.speak(words)
  }
  function toggle(text) {
    if (on && problem === 'blocked') {
      setProblem('')
      return speak(text || 'Voice is on.')
    }
    try {
      localStorage.setItem('voice', on ? 'off' : 'on')
    } catch {
      /* The choice then lasts until the page closes. */
    }
    setOn(!on)
    if (on) speech.cancel()
    else speak('Voice is on.')
  }
  return { on, problem, say: (text) => on && speak(text), toggle }
}

// The rider's directions: to the store, then to the customer once the purchase is recorded.
// Hidden while the rider buys or collects cash, so the live position continues. `next` leads to that screen.
// `detail` is the address and `children` are the call and chat buttons.
export function RiderNavigation({ request: r, hidden, next, detail, children }) {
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
  const now = route && position && progress(route.line, position)
  const weak = position?.accuracy > 100
  const lost = now && now.off > 50 + Math.min(position.accuracy, 100)
  const arrived = now && !lost && now.left < arriveWithin
  const turn = now && !lost && nextTurn(route.steps ?? [], now)
  const sentAt = useRef(0),
    askedAt = useRef(0),
    asking = useRef(0),
    offCount = useRef(0),
    spoken = useRef({}),
    toldLost = useRef(false)
  const voice = useVoice()
  // Speech never includes the customer's name or address.
  const place = toCustomer ? "the customer's location" : 'the store'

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
    return () => speech?.cancel()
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
      offCount.current = lost ? offCount.current + 1 : 0
      if (!lost) toldLost.current = false
    }
    // Two fixes off the route, and at least 30 seconds between requests, to protect the free limit.
    if ((route && offCount.current < 2) || Date.now() - askedAt.current < 30000) return
    askedAt.current = Date.now()
    if (route && !weak && !toldLost.current) {
      toldLost.current = true
      voice.say('Finding a new route.')
    }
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

  // A wrong position must not announce a wrong turn.
  useEffect(() => {
    if (!now || weak || lost) return
    if (spoken.current.line !== route.line) {
      spoken.current = { line: route.line, said: new Set() }
      const first = route.steps?.[0]
      if (first?.type === 'StartAt' && !arrived) voice.say(first.text)
    }
    if (turn) voice.say(cue(turn, spoken.current.said, place))
  }, [position, route?.line])

  if (!target) return null
  const name = toCustomer ? r.customerName : r.store.name
  const start = () => {
    try {
      sessionStorage.setItem('trip', r.id)
    } catch {
      /* Navigation still works; it only has to be started again after a reload. */
    }
    setGps('')
    setBlocked(false)
    // Said during the tap, because phones allow later speech only after that.
    if (!started) voice.say('Navigation started.')
    setStarted(true)
    setAttempt(attempt + 1)
  }
  const needsStart = !started || (gps && (!position || blocked))
  const TurnIcon = turn && turnIcon(turn.step.type)
  const banner = arrived ? (
    <div className="turn">
      <MapPin size={30} />
      <b role="status">You have arrived.</b>
    </div>
  ) : lost ? (
    <div className="turn">
      <b role="status">You left the route.</b>
    </div>
  ) : (
    turn && (
      <div className="turn">
        <TurnIcon size={34} />
        <div>
          <b>{distanceText(turn.distance)}</b>
          <span>{turnText(turn.step, place)}</span>
          {turn.then && <small>Then: {turnText(turn.then, place)}</small>}
        </div>
      </div>
    )
  )
  const trip = (
    <div className="row">
      {now && !arrived && (
        <span>
          <b>{distanceText(now.left)}</b> ·{' '}
          <span>About {minutes((route.time * now.left) / (now.total || 1))}</span>
        </span>
      )}
      {voice.problem === 'none' ? (
        <small>Voice is unavailable on this phone.</small>
      ) : (
        <button
          type="button"
          className="soft"
          onClick={() => voice.toggle(turn && turnText(turn.step, place))}
        >
          {voice.on ? <Volume2 size={17} /> : <VolumeX size={17} />}
          {!voice.on ? 'Voice off' : voice.problem ? 'Tap for voice' : 'Voice on'}
        </button>
      )}
    </div>
  )
  return (
    <section className="stack drive" aria-label="Navigation" hidden={hidden}>
      {started && (
        <MapView
          pins={[
            { pin: target, label: (toCustomer ? 'Customer: ' : 'Store: ') + name, store: !toCustomer },
          ]}
          line={route?.line}
          live={position}
          follow
          banner={banner}
        >
          {trip}
        </MapView>
      )}
      <div className="driveSheet stack">
        {started && (
          <>
            {trip}
            {!position && !gps && <p role="status">Finding your location…</p>}
            <Problem text={gps} />
            <Problem text={current?.problem} />
            {offline && (
              <p role="status" className="warning">
                <b>No connection.</b> Keep driving. The customer sees your last sent position.
              </p>
            )}
          </>
        )}
        <div>
          <h1>
            <small>{toCustomer ? 'Go to the customer: ' : 'Go to the store: '}</small>
            {name}
          </h1>
          {detail && <p>{detail}</p>}
        </div>
        <div className="riderTools">
          {children}
          <a
            className="soft"
            aria-label="Open in Google Maps"
            href={
              'https://www.google.com/maps/dir/?api=1&dir_action=navigate&destination=' +
              target.lat +
              ',' +
              target.lng
            }
            target="_blank"
            rel="noreferrer"
          >
            <Navigation size={20} /> Google Maps
          </a>
        </div>
        <small>
          While navigation is on, the customer and admin see your location until this booking ends. It
          pauses when this page is closed, hidden or your screen is off.
        </small>
      </div>
      <div className="riderAction">
        {needsStart && (
          <button type="button" className="primary" onClick={start}>
            {started ? 'Try again' : 'Start navigation'}
          </button>
        )}
        <button type="button" className={needsStart ? 'soft' : 'primary'} onClick={next.run}>
          {next.label}
        </button>
      </div>
    </section>
  )
}

export const tripPins = (r) => [
  ...(r.store ? [{ pin: r.store.pin, label: 'Store: ' + r.store.name, store: true }] : []),
  { pin: r.pin, label: 'Deliver: ' + r.address },
]

export const locationText = ({ position, failed }) =>
  position
    ? failed
      ? 'Cannot update right now. This is the last known position.'
      : position.seconds > 60
        ? 'Last seen ' + minutes(position.seconds) + ' ago. The rider may have a weak signal.'
        : 'Location updated just now.'
    : failed
      ? 'The rider’s location is unavailable right now.'
      : 'The rider is not sharing a location yet.'

export function useRiderLocation(id, on = true) {
  const [state, setState] = useState(null)
  useEffect(() => {
    if (!on) return
    let active = true
    const load = () => {
      return api('requests/' + id + '/location').then(
        (x) => active && setState(x),
        () => active && setState((old) => ({ position: old?.position ?? null, failed: true }))
      )
    }
    const stop = poll(load, 10000)
    return () => {
      active = false
      stop()
    }
  }, [id, on])
  return state
}

// What admins see during a trip.
export function RiderLocation({ request: r }) {
  const state = useRiderLocation(r.id)
  if (!state) return null
  return (
    <section className="stack rule" aria-label="Rider location">
      <h3>Where your rider is</h3>
      {state.position && <MapView pins={tripPins(r)} live={state.position} />}
      <small role="status">{locationText(state)}</small>
    </section>
  )
}
