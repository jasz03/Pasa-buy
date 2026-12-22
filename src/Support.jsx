import React from 'react'
import { MessageCircle, Phone } from 'lucide-react'
import { money } from './ui'
import { problems } from '../shared/service'

// Kept on the phone, so the contact is still there when the server cannot be reached.
const key = 'pasabuy-support'
export function saveSupport({ phone, messenger }) {
  const text = JSON.stringify({ phone, messenger })
  try {
    if (localStorage.getItem(key) === text) return
    localStorage.setItem(key, text)
  } catch {
    /* Private windows may refuse storage. */
  }
  // public/sw.js reads this copy when the page itself cannot be opened.
  window.caches
    ?.open('pasabuy')
    .then((cache) => cache.put('/support', new Response(text)))
    .catch(() => {})
}
function savedSupport() {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {}
  } catch {
    return {}
  }
}

export function Support() {
  const { phone, messenger } = savedSupport()
  if (!phone && !messenger) return null
  return (
    <div className="support" role="group" aria-label="Contact PASA-BUY">
      <b>Need help?</b>
      {phone && (
        <a className="callLink" href={'tel:' + phone.replace(/[^\d+]/g, '')}>
          <Phone size={17} /> Call {phone}
        </a>
      )}
      {messenger && (
        <a className="callLink" href={messenger} target="_blank" rel="noreferrer">
          <MessageCircle size={17} /> Messenger
        </a>
      )}
    </div>
  )
}

const kinds = Object.entries(problems)

// The customer's reports on one booking, and the form for a new one.
export function ReportProblem({ request: r, act, busy }) {
  const reports = r.reports ?? []
  const waiting = reports.some((x) => !x.closedAt)
  return (
    <>
      {reports.map((x) => (
        <div className="notice stack" key={x.id}>
          <b>
            {problems[x.kind]} · {x.closedAt ? 'Answered' : 'Waiting for an answer'}
          </b>
          <p>{x.text}</p>
          {x.closedAt && (
            <p>
              <b>PASA-BUY:</b> {x.answer}
            </p>
          )}
          {x.refund > 0 && <p>Money given back: {money(x.refund)}</p>}
        </div>
      ))}
      {r.riderId && !r.chatClosed && !waiting && (
        <details>
          <summary>Report a problem</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              act(r, 'report', { kind: form.get('kind'), text: form.get('text') })
            }}
          >
            <label>
              What is the problem?
              <select name="kind" required defaultValue="">
                <option value="" disabled>
                  Choose a problem
                </option>
                {kinds.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <label>
              What happened?
              <textarea name="text" rows="3" required maxLength={1000} />
            </label>
            <small>Only the admin reads this. The rider does not see it.</small>
            <button className="soft" disabled={busy}>
              Send report
            </button>
          </form>
        </details>
      )}
    </>
  )
}
