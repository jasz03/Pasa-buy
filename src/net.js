// Talks to the server on connections that are slow or drop.
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
export const notSent =
  'No reply, so this may not be sent. Check your signal, then tap again. It will not be sent twice.'

async function call(path, options, limit = 12000) {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), limit)
  try {
    const res = await fetch('/api/' + path, { ...options, signal: stop.signal })
    if ([502, 503, 504].includes(res.status)) throw new Error('The server cannot be reached.')
    return { res, obj: [204, 304].includes(res.status) ? {} : await res.json() }
  } catch {
    const error = new Error('No reply from PASA-BUY. Check your signal and try again.')
    throw Object.assign(error, { lost: true })
  } finally {
    clearTimeout(timer)
  }
}

function read({ res, obj }) {
  if (!res.ok) throw new Error(obj.error || obj.message || 'Please try again')
  return obj
}

const json = (body, method = 'POST', headers) => ({
  method,
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
})

export const api = async (path, body, method) => read(await call(path, body ? json(body, method) : {}))

// True while an action is being sent again, for the notice on screen.
let retrying = 0
const listeners = new Set()
function setRetrying(change) {
  retrying += change
  listeners.forEach((tell) => tell())
}
export const isRetrying = () => retrying > 0
export function onRetrying(tell) {
  listeners.add(tell)
  return () => listeners.delete(tell)
}

// One-time numbers of actions without a reply. The same action sent again keeps its number.
const unanswered = new Map()
export function forget(path) {
  for (const id of unanswered.keys()) if (id.startsWith(path + ' ')) unanswered.delete(id)
}
// crypto.randomUUID is missing on pages without HTTPS.
const newNumber = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

// For actions that must happen exactly once. Only a missing reply is tried again, never a refusal.
export async function send(path, body) {
  const id = path + ' ' + JSON.stringify(body)
  const number = unanswered.get(id) ?? newNumber()
  unanswered.set(id, number)
  // Photos need more time on slow data.
  const limit = id.length > 100000 ? 60000 : 12000
  let shown = false
  try {
    for (const pause of [0, 1000, 3000]) {
      if (pause) {
        if (!shown) setRetrying(1)
        shown = true
        await wait(pause + Math.random() * 500)
      }
      try {
        const reply = await call(path, json(body, 'POST', { 'idempotency-key': number }), limit)
        unanswered.delete(id)
        return read(reply)
      } catch (e) {
        if (!e.lost) throw e
      }
    }
  } finally {
    if (shown) setRetrying(-1)
  }
  throw Object.assign(new Error(notSent), { lost: true })
}

let last = null
export async function loadState() {
  const before = last
  const { res, obj } = await call('state', before ? { headers: { 'if-none-match': before.tag } } : {})
  if (res.status === 304) return { ...before.data, serverTime: Number(res.headers.get('x-server-time')) }
  read({ res, obj })
  last = { tag: res.headers.get('etag'), data: obj }
  return obj
}

// Repeats `load`, never two at once. Slower or stopped (0) while the page is hidden,
// and at once when the page is opened again or the signal returns.
export function poll(load, every, hidden = 0) {
  let timer,
    stopped = false,
    running = false
  function plan() {
    clearTimeout(timer)
    const pause = document.hidden ? hidden : every
    if (pause && !stopped) timer = setTimeout(run, pause)
  }
  async function run() {
    if (running || stopped) return
    running = true
    clearTimeout(timer)
    try {
      await load()
    } catch {
      /* The screen shows its own message, and the next round tries again. */
    }
    running = false
    plan()
  }
  const wake = () => (document.hidden ? plan() : run())
  document.addEventListener('visibilitychange', wake)
  addEventListener('online', run)
  run()
  return () => {
    stopped = true
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', wake)
    removeEventListener('online', run)
  }
}

// The unsent request, kept on this phone until it is sent or the person logs out.
const draftKey = 'pasabuy-draft'
export function readDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey))
    return draft && Array.isArray(draft.items) ? draft : {}
  } catch {
    return {}
  }
}
export function saveDraft(draft) {
  try {
    if (draft) localStorage.setItem(draftKey, JSON.stringify(draft))
    else localStorage.removeItem(draftKey)
  } catch {
    /* Private windows may refuse storage. The form still works. */
  }
}
