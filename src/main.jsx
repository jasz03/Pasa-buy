import React, { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import {
  MapPin,
  ChevronDown,
  UserRound,
  ClipboardList,
  LogOut,
  Bike,
  House,
  ShieldCheck,
} from 'lucide-react'
import { Modal, Unread, WeakSignal, api } from './ui'
import { loadState, poll, readDraft, saveDraft } from './net'
import Storefront, { isActive } from './Storefront'
import { AlertCenter, AlertSettings, InstallApp } from './Alerts'
import { saveSupport, Support } from './Support'
import ServiceSwitch from './ServiceSwitch'
import './style.css'

const Operations = lazy(() => import('./Operations'))
function Access({ done }) {
  const [role, setRole] = useState('customer'),
    [signup, setSignup] = useState(false),
    [reset, setReset] = useState(false),
    [notice, setNotice] = useState(''),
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
          if (reset) {
            await api('reset-password', body)
            setReset(false)
            setNotice('Password changed. Log in with your new password.')
            fail('')
            e.target.reset()
            return
          }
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
              setReset(false)
              setNotice('')
              fail('')
            }}
          >
            <Icon size={18} />
            {id}
          </button>
        ))}
      </div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {reset && (
        <p>
          Ask PASA-BUY for a code. We call the mobile number on your account and read the code to you. It
          works for 30 minutes.
        </p>
      )}
      {reset && <Support />}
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
      {reset && (
        <label>
          Code
          <input
            name="code"
            required
            maxLength={20}
            autoComplete="one-time-code"
            placeholder="XXXX-XXXX"
          />
        </label>
      )}
      <label>
        {reset ? 'New password' : 'Password'}
        <input
          name="password"
          type="password"
          minLength="8"
          placeholder="At least 8 characters"
          required
          autoComplete={signup || reset ? 'new-password' : 'current-password'}
        />
      </label>
      {error && (
        <div role="alert" className="warning">
          {error}
        </div>
      )}
      <button className="primary" disabled={busy}>
        {busy
          ? 'One moment…'
          : reset
            ? 'Change password'
            : signup
              ? 'Create customer account'
              : 'Log in as ' + role}
      </button>
      {role !== 'admin' && !signup && (
        <button
          type="button"
          className="link"
          onClick={() => {
            setReset(!reset)
            setNotice('')
            fail('')
          }}
        >
          {reset ? 'Back to login' : 'Forgot password?'}
        </button>
      )}
      {role === 'customer' && !reset && (
        <button
          type="button"
          className="link"
          onClick={() => {
            setSignup(!signup)
            setNotice('')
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
    [loc, setLoc] = useState(() => readDraft().loc ?? null)
  const seq = useRef(0)
  async function refresh() {
    const id = ++seq.current
    try {
      const data = await loadState()
      if (id === seq.current) {
        saveSupport(data.service)
        setState({ ...data, offset: data.serverTime - Date.now() })
        setError('')
      }
    } catch {
      if (id === seq.current) setError('Connection lost. Retrying…')
    }
  }
  const user = state?.user,
    shop = !user || user.role === 'customer'
  // A shopper with nothing in progress needs fewer updates.
  const unread = state?.requests.reduce((sum, r) => sum + (r.unread ?? 0), 0)
  const idle = state && shop && !state.requests.some(isActive)
  useEffect(() => poll(refresh, idle ? 30000 : 7000, 60000), [idle])
  async function logout(path = 'logout') {
    try {
      await api(path, {})
      saveDraft(null)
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
      <WeakSignal />
      <AlertCenter user={user} alert={state?.alert} refresh={refresh} />
      <header className="top" data-shop={shop}>
        <div className="wrap row">
          <a className="brand" href="/">
            <img src="/mark.svg" alt="" />
            PasaBuy
          </a>
          {shop && (
            <button className="where" onClick={() => open('location')} aria-label="Set delivery pin">
              <MapPin size={20} />
              <span>
                <small>Deliver to</small>
                <b>{loc?.address || 'Set your address'}</b>
              </span>
              <ChevronDown size={15} />
            </button>
          )}
          <div className="right">
            {shop && (
              <button
                className="ordersbtn"
                onClick={() => (user ? open('requests') : setAuth(true))}
                aria-label="My requests"
              >
                <ClipboardList size={19} />
                <span>My requests</span>
                <Unread count={unread} />
              </button>
            )}
            {user?.role === 'rider' ? null : user ? (
              <>
                {!shop && <ServiceSwitch service={state.service} refresh={refresh} />}
                <button className="username" aria-label="Account" onClick={() => open('account')}>
                  <UserRound size={18} />
                  <span>
                    {user.name} · {user.role}
                  </span>
                </button>
                {shop && (
                  <button className="soft" aria-label="Log out" onClick={() => logout()}>
                    <LogOut size={17} />
                    <span>Log out</span>
                  </button>
                )}
              </>
            ) : (
              <button className="primary login" onClick={() => setAuth(true)}>
                <UserRound size={18} />
                Log in
              </button>
            )}
          </div>
        </div>
      </header>
      {error && (
        <div className="warning wrap">
          <p>{error}</p>
          <Support />
        </div>
      )}
      <main className={state && shop ? 'shop' : 'wrap'}>
        {!state ? (
          <p className="loading">Loading PasaBuy…</p>
        ) : shop ? (
          <Storefront {...{ state, refresh, open, sheet, loc, setLoc, setAuth }} />
        ) : (
          <Suspense fallback={<p>Opening dashboard…</p>}>
            <Operations state={state} refresh={refresh} open={open} />
          </Suspense>
        )}
      </main>
      {state && shop && (
        <nav className="bottomNav" aria-label="Main">
          <button aria-current={sheet === '' ? 'page' : undefined} onClick={() => open('')}>
            <House size={21} /> Home
          </button>
          <button
            aria-current={sheet === 'requests' ? 'page' : undefined}
            onClick={() => (user ? open('requests') : setAuth(true))}
          >
            <ClipboardList size={21} /> My requests
            <Unread count={unread} />
          </button>
          <button
            aria-current={sheet === 'account' ? 'page' : undefined}
            onClick={() => (user ? open('account') : setAuth(true))}
          >
            <UserRound size={21} /> {user ? 'Account' : 'Log in'}
          </button>
        </nav>
      )}
      {user && sheet === 'account' && (
        <Modal title="Account" close={() => open('')}>
          <div className="stack">
            <div>
              <h3>{user.name}</h3>
              <p>{user.email}</p>
              {user.phone && <p>{user.phone}</p>}
            </div>
            <AlertSettings />
            <InstallApp />
            <Support />
            <button className="soft" onClick={() => logout()}>
              <LogOut size={17} /> Log out
            </button>
            <button className="link" onClick={() => logout('logout-all')}>
              Log out on all devices
            </button>
            <small>Use this if you lost a phone or used a shared one.</small>
          </div>
        </Modal>
      )}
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
