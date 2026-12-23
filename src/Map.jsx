import React, { useRef, useEffect, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, MapPin, Navigation, Maximize2, Minimize2, Undo2 } from 'lucide-react'
import { api, money } from './ui'
import { FeeLines } from './RequestParts'
import { base as center, storeTooFar } from '../shared/route'

const marker = L.divIcon({
  className: 'pinIcon',
  html: '<i></i>',
  iconSize: [34, 40],
  iconAnchor: [17, 40],
})
// Free space around the pins for their names.
const room = { paddingTopLeft: [55, 75], paddingBottomRight: [55, 60] }
const point = (p) => ({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) })

const storeMarker = L.divIcon({ ...marker.options, className: 'pinIcon storePin' })
// Leaflet reads tooltip strings as HTML, and these names are typed by customers.
const plainText = (text) => Object.assign(document.createElement('span'), { textContent: text })

// `pin` is one editable pin, `points` a boundary, `pins` a fixed set of named places.
// `line` is a route and `live` the rider's moving position, which `follow` keeps in view.
// `banner` shows above the map and `children` below the full-screen map.
export function MapView({
  pin,
  onChange,
  points,
  pins,
  line,
  live,
  follow,
  banner,
  zoom = 15,
  children,
}) {
  const box = useRef(),
    node = useRef(),
    map = useRef(),
    change = useRef(onChange),
    centred = useRef(false)
  const [failed, setFailed] = useState(false),
    [expanded, expand] = useState(false),
    [following, setFollowing] = useState(true)
  change.current = onChange
  useEffect(() => {
    if (!expanded) return
    map.current.scrollWheelZoom.enable()
    // Escape or the phone's back button closes the large map first, not the dialog around it.
    const dialog = box.current.closest('dialog')
    const cancel = (e) => {
      e.preventDefault()
      e.stopImmediatePropagation()
      expand(false)
    }
    const key = (e) => e.key === 'Escape' && cancel(e)
    dialog?.addEventListener('cancel', cancel, true)
    document.addEventListener('keydown', key, true)
    return () => {
      map.current?.scrollWheelZoom.disable()
      dialog?.removeEventListener('cancel', cancel, true)
      document.removeEventListener('keydown', key, true)
    }
  }, [expanded])
  useEffect(() => {
    const el = L.map(node.current, { scrollWheelZoom: false }).setView(
      pin || points?.[0] || center,
      zoom
    )
    map.current = el
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | Powered by <a href="https://www.geoapify.com/">Geoapify</a>',
    }).addTo(el)
    // Above the place names, so a label never hides the rider.
    el.createPane('live').style.zIndex = 660
    const error = () => setFailed(true)
    tiles.on('tileerror', error)
    tiles.on('tileload', () => setFailed(false))
    el.on('dragstart', () => setFollowing(false))
    el.on('click', (e) => change.current?.(point(e.latlng)))
    const obs = new ResizeObserver(() => el.invalidateSize())
    obs.observe(node.current)
    return () => {
      obs.disconnect()
      map.current = null
      el.remove()
    }
  }, [])
  useEffect(() => {
    const layer = L.layerGroup().addTo(map.current)
    if (points) {
      L.polygon(points, { color: '#c8102e' }).addTo(layer)
      points.forEach((p) => L.circleMarker(p, { radius: 4, color: '#7d0a1d' }).addTo(layer))
    } else if (pin) {
      const m = L.marker(pin, { icon: marker, draggable: !!onChange, title: 'Delivery pin' }).addTo(
        layer
      )
      m.on('dragend', () => change.current(point(m.getLatLng())))
      map.current.panTo(pin)
    } else if (pins) {
      for (const { pin, label, store } of pins)
        L.marker(pin, { icon: store ? storeMarker : marker, title: label })
          .bindTooltip(plainText(label), { permanent: true, direction: 'top', offset: [0, -36] })
          .addTo(layer)
      if (line) L.polyline(line, { color: '#c8102e', weight: 5, opacity: 0.8 }).addTo(layer)
      if (!follow || !live)
        map.current.fitBounds(L.latLngBounds([...pins.map((x) => x.pin), ...(line ?? [])]), {
          ...room,
          maxZoom: 16,
          // Leaflet throws if a map is closed during its zoom animation.
          animate: false,
        })
    }
    return () => layer.remove()
  }, [pin, points, JSON.stringify(pins), line])
  useEffect(() => {
    if (!live) return
    const dot = L.circleMarker(live, {
      pane: 'live',
      radius: 9,
      color: '#fff',
      weight: 3,
      fillColor: '#1a66c2',
      fillOpacity: 1,
    })
      .bindTooltip('Rider')
      .addTo(map.current)
    if (follow && following) {
      const zoom = centred.current ? map.current.getZoom() : 17
      // Below the middle, so that the turn box over the map never covers the rider.
      const middle = map.current.project(live, zoom).subtract([0, map.current.getSize().y * 0.22])
      map.current.setView(map.current.unproject(middle, zoom), zoom, { animate: false })
      centred.current = true
    } else if (!follow && !map.current.getBounds().contains(live))
      // Keeps the store and the destination in view with the rider.
      map.current.fitBounds(L.latLngBounds([...pins.map((x) => x.pin), live]), {
        ...room,
        maxZoom: 16,
        animate: false,
      })
    return () => dot.remove()
  }, [live?.lat, live?.lng, following])
  return (
    <div ref={box} className={expanded ? 'mapBox expanded' : 'mapBox'}>
      {banner}
      <div className="mapFrame">
        <div ref={node} className="mapview" aria-label="Delivery map" />
        <button
          type="button"
          className="mapExpand"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          {expanded ? 'Close map' : 'Expand map'}
        </button>
        {follow && live && !following && (
          <button
            type="button"
            className="mapExpand mapFollow"
            onClick={() => {
              centred.current = false
              setFollowing(true)
            }}
          >
            <Navigation size={17} /> Follow me
          </button>
        )}
      </div>
      {expanded && children && (
        <div className="mapSheet stack">
          {children}
          <button type="button" className="primary" onClick={() => expand(false)}>
            Done
          </button>
        </div>
      )}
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

// Picks the delivery location, or with `store` the shop to buy from.
// `phone` is the customer's contact number for this request.
export default function Location({ current, previous, save, phone, storeKm }) {
  // Only a store has a distance limit.
  const store = !!storeKm
  const [pin, setPin] = useState(current?.pin || null),
    [choice, choose] = useState(current?.area || '')
  const [result, setResult] = useState(null),
    [err, setErr] = useState(''),
    [coords, setCoords] = useState('')
  const [busy, setBusy] = useState(false)
  // `own` is true once the customer typed the text, which a lookup must then never replace.
  const [address, setAddress] = useState({ text: current?.address || '', own: !!current?.ownAddress }),
    [name, setName] = useState({ text: current?.name || '', own: !!current?.ownName }),
    [found, setFound] = useState(null),
    [looking, setLooking] = useState(false)
  const lookup = useRef(0)
  function findAddress(p) {
    const id = ++lookup.current
    setFound(null)
    setLooking(true)
    // Text found for the earlier pin is wrong for this one.
    const clear = (x) => (x.own ? x : { text: '', own: false })
    setAddress(clear)
    setName(clear)
    setTimeout(async () => {
      if (id !== lookup.current) return
      const result = await api('address', p).catch(() => ({
        name: '',
        address: '',
        problem: 'Address lookup is unavailable right now. Please type the address.',
      }))
      if (id !== lookup.current) return
      const fill = (text) => (x) => (x.own ? x : { text, own: false })
      setFound(result)
      setLooking(false)
      setAddress(fill(result.address))
      setName(fill(result.name))
    }, 500)
  }
  useEffect(() => () => void lookup.current++, [])
  function set(p, search = true) {
    setPin(p)
    if (search) findAddress(p)
    else {
      lookup.current++
      setFound(null)
      setLooking(false)
    }
    setResult(null)
    setErr('')
    choose('')
    setCoords(p.lat + ', ' + p.lng)
  }
  useEffect(() => {
    if (!pin || store) return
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
  const far = store && pin && storeTooFar(pin, storeKm)
  const locate = (
    <button className="soft" type="button" onClick={gps} disabled={busy}>
      <LocateFixed size={16} />
      {busy ? 'Locating…' : 'Use my location'}
    </button>
  )
  return (
    <form
      className="locationForm"
      onSubmit={(e) => {
        e.preventDefault()
        const text = address.text.trim()
        if (store) {
          if (!name.text.trim()) return setErr('Add the store name.')
          if (pin && !far)
            save({
              pin,
              name: name.text.trim(),
              address: text,
              ownName: name.own,
              ownAddress: address.own,
            })
          return
        }
        if (!text) return setErr('Add your address or a landmark.')
        const { notes } = Object.fromEntries(new FormData(e.target))
        if (estimate)
          save({ pin, address: text, ownAddress: address.own, notes, area: estimate.area, estimate })
      }}
    >
      <div className="stack">
        <MapView pin={pin} onChange={set}>
          <div className="row">
            <div>
              <b>{(store && name.text) || address.text || (pin ? 'Pin placed' : 'No pin yet')}</b>
              <p>
                {looking
                  ? 'Finding address…'
                  : estimate
                    ? estimate.area + ' · Delivery fee ' + money(estimate.fee)
                    : store
                      ? 'Tap the map where the store is.'
                      : 'Tap the map or drag your pin.'}
              </p>
            </div>
            {locate}
          </div>
          {(err || far) && <p className="warning">{err || far}</p>}
        </MapView>
        <div className="row mapRow">
          <p>{store ? 'Tap the map where the store is.' : 'Tap the map or drag your pin.'}</p>
          {locate}
        </div>
      </div>
      <div className="stack">
        {previous && (
          <button
            className="soft"
            type="button"
            onClick={(e) => {
              const form = e.currentTarget.form
              form.elements.notes.value = ''
              setAddress({ text: previous.address, own: true })
              set(previous.pin, false)
              choose(previous.area)
            }}
          >
            Use last delivery address
          </button>
        )}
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
        {store && (
          <label>
            Store name
            <input
              name="storeName"
              autoComplete="off"
              value={name.text}
              onChange={(e) => setName({ text: e.target.value, own: !!e.target.value })}
              required
              maxLength="100"
              placeholder="Which store should the rider go to?"
            />
          </label>
        )}
        {store && name.own && found?.name && found.name !== name.text && (
          <button
            type="button"
            className="link"
            onClick={() => setName({ text: found.name, own: false })}
          >
            Use “{found.name}”
          </button>
        )}
        <label>
          {store ? 'Store address or landmark (optional)' : 'Street address or landmark'}
          <input
            name="address"
            autoComplete={store ? 'off' : 'street-address'}
            value={address.text}
            onChange={(e) => setAddress({ text: e.target.value, own: !!e.target.value })}
            required={!store}
            minLength={store ? undefined : 3}
            maxLength="200"
            placeholder={looking ? 'Finding address…' : 'House number, street, barangay'}
          />
        </label>
        {address.own && found?.address && found.address !== address.text && (
          <button
            type="button"
            className="link"
            onClick={() => setAddress({ text: found.address, own: false })}
          >
            Use the address at this pin: “{found.address}”
          </button>
        )}
        {found && !found.address && !address.text && (
          <small role="status">
            {found.problem || 'No address found for this pin. Please type it.'}
          </small>
        )}
        {!store && (
          <label>
            Delivery notes (optional)
            <input
              name="notes"
              defaultValue={current?.notes}
              maxLength="200"
              placeholder="Gate color, floor, or instructions"
            />
          </label>
        )}
        {phone && (
          <label>
            Contact number
            <input
              type="tel"
              autoComplete="tel"
              value={phone.value}
              onChange={(e) => phone.set(e.target.value)}
              placeholder="09XX XXX XXXX"
            />
          </label>
        )}
        <div className="stickyBar stack">
          {(err || far) && <p className="warning">{err || far}</p>}
          <button className="primary" disabled={(store ? !pin || far : !estimate) || busy}>
            {store ? 'Use this store' : 'Use this address'}
          </button>
        </div>
      </div>
    </form>
  )
}
