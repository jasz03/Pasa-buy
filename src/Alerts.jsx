import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell, X } from 'lucide-react'
import { api } from './ui'

const supported = () => window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent)
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

const bytes = (text) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const phone = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription()
const report = (sub) => api('push', { endpoint: sub.endpoint })

// Chrome offers the installation once, possibly before anyone opens Account.
let offer = null
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  offer = e
})

// Browsers allow sound only after the first tap on the page.
let audio
addEventListener('pointerdown', () => (audio ??= window.AudioContext && new AudioContext()), {
  once: true,
})
function beep() {
  navigator.vibrate?.([200, 100, 200])
  if (!audio) return
  audio.resume()
  for (const [start, pitch] of [
    [0, 880],
    [0.22, 1175],
  ]) {
    const tone = audio.createOscillator(),
      volume = audio.createGain(),
      at = audio.currentTime + start
    tone.frequency.value = pitch
    volume.gain.setValueAtTime(0.25, at)
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.2)
    tone.connect(volume).connect(audio.destination)
    tone.start(at)
    tone.stop(at + 0.2)
  }
}

// Sound and message while the app is open. Also keeps this phone's registration up to date.
export function AlertCenter({ user, alert, refresh }) {
  const [shown, setShown] = useState(null)
  const [, moveAlert] = useState(0)
  const seen = useRef({})
  const latest = useRef(refresh)
  latest.current = refresh
  useEffect(() => {
    const update = () => latest.current()
    const fromWorker = (e) => e.data === 'refresh' && update()
    addEventListener('refresh', update)
    // Also without alerts: it shows the support contact when the server is down.
    navigator.serviceWorker?.register('/sw.js').catch(() => {})
    if (!supported()) return () => removeEventListener('refresh', update)
    navigator.serviceWorker.addEventListener('message', fromWorker)
    return () => {
      removeEventListener('refresh', update)
      navigator.serviceWorker.removeEventListener('message', fromWorker)
    }
  }, [])
  // After a new login, the alerts of this phone belong to the new person.
  useEffect(() => {
    if (user && supported())
      phone()
        .then((sub) => sub && report(sub))
        .catch(() => {})
  }, [user?.id])
  useEffect(() => {
    const before = seen.current
    seen.current = { user: user?.id, alert: alert?.id ?? 0 }
    if (!user) return setShown(null)
    // Alerts from before this page was opened are not news.
    if (before.user !== user.id || !alert || alert.id <= before.alert) return
    setShown(alert)
    beep()
    const timer = setTimeout(() => setShown(null), 10000)
    return () => clearTimeout(timer)
  }, [user?.id, alert?.id])
  if (!shown) return null
  // Inside an open dialog, because nothing outside it can be tapped. In the top layer, so nothing covers it.
  return createPortal(
    <div
      key={shown.id}
      className="alertToast"
      role="status"
      popover="manual"
      ref={(el) => {
        if (el?.isConnected) el.showPopover?.()
        // Its dialog closed in the same moment, so draw it again in what is open now.
        else if (el) moveAlert((n) => n + 1)
      }}
    >
      <Bell size={18} />
      <span>{shown.text}</span>
      <button type="button" className="icon" aria-label="Close alert" onClick={() => setShown(null)}>
        <X size={18} />
      </button>
    </div>,
    [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  )
}

// On and off for this phone. `compact` shows only what still has to be done.
export function AlertSettings({ compact = false }) {
  const [on, setOn] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const can = supported()
  const blocked = can && Notification.permission === 'denied'
  useEffect(() => {
    if (can)
      phone().then(
        (sub) => setOn(!!sub),
        () => setOn(false)
      )
  }, [])
  async function change(work) {
    setBusy(true)
    fail('')
    try {
      await work()
    } catch (e) {
      fail(e.message || 'Alerts could not be changed. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const start = () =>
    change(async () => {
      if ((await Notification.requestPermission()) !== 'granted') return setOn(false)
      const { key } = await api('push')
      const { pushManager } = await navigator.serviceWorker.ready
      await (await pushManager.getSubscription())?.unsubscribe()
      const sub = await pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytes(key),
      })
      await report(sub)
      setOn(true)
    })
  const stop = () =>
    change(async () => {
      const sub = await phone()
      if (sub) {
        await api('push/off', { endpoint: sub.endpoint })
        await sub.unsubscribe()
      }
      setOn(false)
    })
  if (compact && (on || (can && on === null) || (!can && !apple))) return null
  return (
    <section className="notice stack" aria-label="Alerts on this device">
      <b>{on ? 'Alerts are on for this device' : 'Get alerts on this device'}</b>
      {!can &&
        (apple && !installed() ? (
          <p>
            On iPhone, install the app first: tap Share, then Add to Home Screen. Open PasaBuy from there
            and turn on alerts.
          </p>
        ) : (
          <p>
            {window.isSecureContext
              ? 'This browser cannot show alerts. Keep the app open instead.'
              : 'Alerts need a secure (HTTPS) address. Keep the app open instead.'}
          </p>
        ))}
      {blocked && <p>Alerts are blocked. Allow notifications for this site in your browser settings.</p>}
      {can && !blocked && !on && (
        <>
          <p>Get booking news even when the app is closed.</p>
          <button type="button" className="soft" disabled={busy || on === null} onClick={start}>
            <Bell size={17} /> Turn on alerts
          </button>
        </>
      )}
      {on && !blocked && (
        <button type="button" className="link" disabled={busy} onClick={stop}>
          Turn off alerts
        </button>
      )}
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </section>
  )
}

export function InstallApp() {
  const [ready, setReady] = useState(!!offer && !installed())
  if (!ready) return null
  return (
    <button
      type="button"
      className="soft"
      onClick={() => {
        offer.prompt()
        offer = null
        setReady(false)
      }}
    >
      Install PasaBuy on this phone
    </button>
  )
}
