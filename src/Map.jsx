import React, { useRef, useEffect, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, MapPin, Undo2 } from 'lucide-react'
import { api } from './ui'
import { FeeLines } from './RequestParts'

const center = { lat: 8.0445, lng: 126.063 }
const marker = L.divIcon({
  className: 'pinIcon',
  html: '<i></i>',
  iconSize: [34, 40],
  iconAnchor: [17, 40],
})
const point = (p) => ({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) })

export function MapView({ pin, onChange, points, zoom = 15 }) {
  const node = useRef(),
    map = useRef(),
    change = useRef(onChange)
  const [failed, setFailed] = useState(false)
  change.current = onChange
  useEffect(() => {
    const el = L.map(node.current, { scrollWheelZoom: false }).setView(
      pin || points?.[0] || center,
      zoom
    )
    map.current = el
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(el)
    const error = () => setFailed(true)
    tiles.on('tileerror', error)
    tiles.on('tileload', () => setFailed(false))
    el.on('click', (e) => change.current?.(point(e.latlng)))
    const obs = new ResizeObserver(() => el.invalidateSize())
    obs.observe(node.current)
    return () => {
      obs.disconnect()
      el.remove()
    }
  }, [])
  useEffect(() => {
    const layer = L.layerGroup().addTo(map.current)
    if (points) {
      L.polygon(points, { color: '#00845f' }).addTo(layer)
      points.forEach((p) => L.circleMarker(p, { radius: 4, color: '#005541' }).addTo(layer))
    } else if (pin) {
      const m = L.marker(pin, { icon: marker, draggable: !!onChange, title: 'Delivery pin' }).addTo(
        layer
      )
      m.on('dragend', () => change.current(point(m.getLatLng())))
      map.current.panTo(pin)
    }
    return () => layer.remove()
  }, [pin, points])
  return (
    <div>
      <div ref={node} className="mapview" aria-label="Delivery map" />
      {failed && <p role="alert">Map tiles unavailable. Check your connection or use coordinates.</p>}
    </div>
  )
}

export function ZoneEditor({ settings }) {
  const [zones, setZones] = useState(null),
    [area, setArea] = useState(settings.rates[0].area),
    [points, setPoints] = useState([]),
    [msg, setMsg] = useState('')
  useEffect(() => {
    api('zones')
      .then((x) => {
        setZones(x.zones)
        setPoints(x.zones.find((z) => z.area === area)?.points || [])
      })
      .catch((e) => setMsg(e.message))
  }, [])
  async function save() {
    try {
      const next = zones.filter((z) => z.area !== area)
      if (points.length) next.push({ area, points })
      await api('zones', { zones: next }, 'PUT')
      setZones(next)
      setMsg('Saved ' + area + ' boundary settings.')
    } catch (e) {
      setMsg(e.message)
    }
  }
  return (
    <section className="panel stack">
      <h2>Custom delivery boundaries</h2>
      <p>
        Choose a tariff, then tap the map around its service area. Custom boundaries replace automatic
        matches inside the drawn shape. Avoid overlaps.
      </p>
      <select
        value={area}
        onChange={(e) => {
          setArea(e.target.value)
          setPoints(zones?.find((z) => z.area === e.target.value)?.points || [])
          setMsg('')
        }}
      >
        {settings.rates.map((r) => (
          <option key={r.area}>{r.area}</option>
        ))}
      </select>
      <MapView
        key={area + !!zones}
        points={points}
        zoom={10}
        onChange={(p) => setPoints([...points, p])}
      />
      <div className="row">
        <span>{points.length} corners</span>
        <button className="soft" onClick={() => setPoints(points.slice(0, -1))}>
          <Undo2 size={16} /> Undo
        </button>
        <button className="soft" onClick={() => setPoints([])}>
          Clear
        </button>
      </div>
      <button
        className="primary"
        disabled={!zones || (!!points.length && points.length < 3)}
        onClick={save}
      >
        {points.length ? 'Save boundary' : 'Remove custom boundary'}
      </button>
      {msg && <p role="status">{msg}</p>}
    </section>
  )
}

export default function Location({ current, previous, save }) {
  const [pin, setPin] = useState(current?.pin || null),
    [choice, choose] = useState(current?.area || '')
  const [result, setResult] = useState(null),
    [err, setErr] = useState(''),
    [coords, setCoords] = useState('')
  const [busy, setBusy] = useState(false)
  function set(p) {
    setPin(p)
    setResult(null)
    setErr('')
    choose('')
    setCoords(p.lat + ', ' + p.lng)
  }
  useEffect(() => {
    if (!pin) return
    let active = true
    api('locate', { ...pin, ...(choice ? { area: choice } : {}) })
      .then((r) => {
        if (active) setResult(r)
      })
      .catch((e) => {
        if (active) setErr(e.message)
      })
    return () => {
      active = false
    }
  }, [pin, choice])
  function gps() {
    if (!navigator.geolocation) return setErr('Location needs HTTPS or localhost. Tap the map instead.')
    setBusy(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        setBusy(false)
        set(point({ lat: c.latitude, lng: c.longitude }))
      },
      () => {
        setBusy(false)
        setErr('Unable to get location. Tap your address on the map.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }
  const estimate = result?.estimate
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const { address, notes } = Object.fromEntries(new FormData(e.target))
        if (!address.trim()) return setErr('Add your address or a landmark.')
        if (estimate) save({ pin, address: address.trim(), notes, area: estimate.area, estimate })
      }}
    >
      <div className="row">
        <p>Tap the map or drag your pin.</p>
        <button className="link" type="button" onClick={gps} disabled={busy}>
          <LocateFixed size={16} />
          {busy ? 'Locating…' : 'Use my location'}
        </button>
      </div>
      {previous && (
        <button
          className="soft"
          type="button"
          onClick={(e) => {
            const form = e.currentTarget.form
            form.elements.address.value = previous.address
            form.elements.notes.value = ''
            set(previous.pin)
            choose(previous.area)
          }}
        >
          Use last delivery address
        </button>
      )}
      <MapView pin={pin} onChange={set} />
      <details>
        <summary>{pin ? pin.lat + ', ' + pin.lng : 'Enter coordinates manually'}</summary>
        <div className="row">
          <input
            placeholder="Latitude, longitude"
            aria-label="Coordinates"
            value={coords}
            onChange={(e) => setCoords(e.target.value)}
          />
          <button
            type="button"
            className="soft"
            onClick={() => {
              const [lat, lng] = coords.split(',').map(Number)
              if (
                !Number.isFinite(lat) ||
                !Number.isFinite(lng) ||
                Math.abs(lat) > 85 ||
                Math.abs(lng) > 180
              )
                return setErr('Enter valid latitude and longitude.')
              set({ lat, lng })
            }}
          >
            Locate
          </button>
        </div>
      </details>
      {result?.areas.length > 1 && (
        <select
          aria-label="Service area"
          value={choice}
          onChange={(e) => {
            setResult(null)
            choose(e.target.value)
          }}
        >
          <option value="">Confirm your service area</option>
          {result.areas.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      )}
      {estimate && (
        <div className="stack notice" aria-live="polite">
          <b>
            <MapPin size={16} /> {estimate.area}
          </b>
          <FeeLines request={estimate} total={estimate.fee} totalLabel="Delivery fee" />
        </div>
      )}
      {result && !result.areas.length && (
        <p className="warning" role="alert">
          {result.overlap
            ? 'This pin is where two delivery areas overlap, so we can’t confirm the fee. Check that the pin is on your exact address.'
            : 'This pin is outside the delivery areas we can confirm, so we can’t show a fee or take a request here yet.'}
        </p>
      )}
      <label>
        Street address or landmark
        <input
          name="address"
          autoComplete="street-address"
          defaultValue={current?.address}
          required
          minLength="3"
          maxLength="200"
          placeholder="House number, street, barangay"
        />
      </label>
      <label>
        Delivery notes (optional)
        <input
          name="notes"
          defaultValue={current?.notes}
          maxLength="200"
          placeholder="Gate color, floor, or instructions"
        />
      </label>
      {err && <p className="warning">{err}</p>}
      <button className="primary" disabled={!estimate || busy}>
        Confirm location
      </button>
    </form>
  )
}
