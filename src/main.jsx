import React, { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import {
  MapPin,
  ChevronDown,
  UserRound,
  ReceiptText,
  LogOut,
  ShoppingBag,
  Store,
  Bike,
  ShieldCheck,
} from 'lucide-react'
import { Modal, api } from './ui'
import Storefront from './Storefront'
import './style.css'

const Operations = lazy(() => import('./Operations'))
function Access({ done }) {
  const [role, setRole] = useState('customer'),
    [signup, setSignup] = useState(false),
    [error, fail] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const body = Object.fromEntries(new FormData(e.target))
        if (!signup) body.role = role
        setBusy(true)
        try {
          await api(signup ? 'register' : 'login', body)
          await done()
        } catch (e) {
          fail(e.message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <div className="tabs">
        {[
          ['customer', UserRound],
          ['rider', Bike],
          ['admin', ShieldCheck],
        ].map(([id, Icon]) => (
          <button
            className={role === id ? 'active' : ''}
            type="button"
            key={id}
            onClick={() => {
              setRole(id)
              setSignup(false)
              fail('')
            }}
          >
            <Icon size={18} />
            {id}
          </button>
        ))}
      </div>
      {signup && (
        <>
          <label>
            Full name
            <input name="name" autoComplete="name" required minLength="2" maxLength="70" />
          </label>
          <label>
            Mobile number
            <input type="tel" name="phone" placeholder="09XX XXX XXXX" required autoComplete="tel" />
          </label>
        </>
      )}
      <label>
        Email address
        <input type="email" name="email" required autoComplete="username" />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          minLength="8"
          placeholder="At least 8 characters"
          required
          autoComplete={signup ? 'new-password' : 'current-password'}
        />
      </label>
      {error && (
        <div role="alert" className="warning">
          {error}
        </div>
      )}
      <button className="primary" disabled={busy}>
        {busy ? 'One moment…' : signup ? 'Create customer account' : 'Log in as ' + role}
      </button>
      {role === 'customer' && (
        <button
          type="button"
          className="link"
          onClick={() => {
            setSignup(!signup)
            fail('')
          }}
        >
          {signup ? 'Already registered? Log in' : 'New to PasaBuy? Create an account'}
        </button>
      )}
    </form>
  )
}

function App() {
  const [state, setState] = useState(),
    [auth, setAuth] = useState(false),
    [error, setError] = useState(''),
    [sheet, open] = useState(''),
    [loc, setLoc] = useState(null),
    [count, setCount] = useState(0)
  const seq = useRef(0)
  async function refresh() {
    const id = ++seq.current
    try {
      const data = await api('state')
      if (id === seq.current) {
        setState({ ...data, offset: data.serverTime - Date.now() })
        setError('')
      }
    } catch {
      if (id === seq.current) setError('Connection lost. Retrying…')
    }
  }
  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 7000)
    return () => clearInterval(t)
  }, [])
  const user = state?.user,
    shop = !user || user.role === 'customer'
  async function logout() {
    try {
      await api('logout', {})
      setState(null)
      setLoc(null)
      open('')
      await refresh()
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <>
      <header className="top">
        <div className="wrap row">
          <a className="brand" href="/">
            <img src="/mark.svg" alt="" />
            Pasa<span>Buy</span>
          </a>
          {shop && (
            <button className="where" onClick={() => open('location')} aria-label="Set delivery pin">
              <MapPin size={20} />
              <span>{loc?.address || 'Trento Poblacion'}</span>
              <ChevronDown size={15} />
            </button>
          )}
          <div className="right">
            {shop && (
              <button
                className="ordersbtn"
                onClick={() => (user ? open('history') : setAuth(true))}
                aria-label="My orders"
              >
                <ReceiptText size={19} />
                <span>My orders</span>
              </button>
            )}
            {user ? (
              <>
                <span className="username">
                  {user.name} · {user.role}
                </span>
                <button className="soft" aria-label="Log out" onClick={logout}>
                  <LogOut size={17} />
                  <span>Log out</span>
                </button>
              </>
            ) : (
              <button className="primary login" onClick={() => setAuth(true)}>
                <UserRound size={18} />
                Log in
              </button>
            )}
            {shop && (
              <button className="cartIcon" aria-label="View order" onClick={() => open('cart')}>
                <ShoppingBag size={20} />
                {count > 0 && <b>{count}</b>}
              </button>
            )}
          </div>
        </div>
      </header>
      {error && <p className="warning wrap">{error}</p>}
      <main className="wrap">
        {!state ? (
          <p>Loading PasaBuy…</p>
        ) : shop ? (
          <Storefront {...{ state, refresh, open, sheet, loc, setLoc, setAuth, setCount }} />
        ) : (
          <Suspense fallback={<p>Opening dashboard…</p>}>
            <Operations state={state} refresh={refresh} />
          </Suspense>
        )}
      </main>
      {auth && (
        <Modal title="Welcome to PasaBuy" close={() => setAuth(false)}>
          <Access
            done={async () => {
              setAuth(false)
              await refresh()
            }}
          />
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
