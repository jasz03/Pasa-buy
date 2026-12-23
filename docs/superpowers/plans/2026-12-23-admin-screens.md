# Admin Screens Implementation Plan

> **For agentic workers:** execute natively, task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the admin sees at once what needs action, who is riding and who holds cash, and opens one booking at a time.

**Architecture:** `src/AdminHome.jsx` is the Home screen. `src/Bookings.jsx` is the list with one open booking. `src/Operations.jsx` keeps the menu and groups the present tools. `server/timeline.js` turns saved events into lines of text.

**Tech Stack:** React, Vite, Fastify, `node:sqlite`, `node:test`, Playwright.

**Spec:** [DASHBOARD-DESIGN.md](../../DASHBOARD-DESIGN.md), part 2 (improvements 2, 4, 5 and 8). Approved by the owner on 23 December 2026.

## Global Constraints

- No new packages, no migration, no change of booking or money rules.
- Amber means "needs action" and nothing else. Every status also has words.
- Old menu orders move to Settings. Nothing is deleted.
- Nothing may scroll sideways at 320px. The rider and customer screens do not change.
- Rider phone numbers in the rider list and the timeline are for admins only.

## Decisions made while planning

- Search looks through all bookings, whatever filter is chosen, so a reference is always found.
- After a decision the booking leaves the list but stays open, so the admin sees the result.
- A booking is never opened by itself: the list changes order while new bookings arrive.
- Rows show the full reference, because the last four characters can repeat on another day.
- Pause asks once before it stops new requests. It keeps the opening hours and contact as they are.

## Review Focus

- The timeline names the right person after a rider change (`test/fulfilment.test.js`).
- A rider or customer asks for a timeline: refused (`test/fulfilment.test.js`).
- A rider to whom PASA-BUY owes money does not lower the total cash to remit (`qa/incidents.mjs`).
- A booking that is closed while it is open on the screen stays readable (`qa/incidents.mjs`).
- Pause from the header keeps the saved opening hours and contact (`qa/reports.mjs`).

### Task 1: Timeline and rider phones on the server

**Files:** create `server/timeline.js`; modify `server/app.js`, `test/fulfilment.test.js`.

**Produces:** `timeline(db, requestId): { at, text }[]`, newest first; `GET /api/requests/:id/timeline` for admins; `phone` on each of `state.riders`.

- [ ] Write the failing tests: full booking with a rider change, a report and a remittance; 403 for others.
- [ ] Implement, run `node --test test/fulfilment.test.js`.

### Task 2: Menu, Home and header

**Files:** create `src/AdminHome.jsx`, `src/ServiceSwitch.jsx`; modify `src/Operations.jsx`, `src/Incidents.jsx`, `src/main.jsx`, `shared/service.js`, CSS.

- [ ] Home, Bookings, Money, People, Settings; at the bottom below 1000px, at the side above.
- [ ] Needs action, in progress, riders with call buttons, cash to remit.
- [ ] Open, closed or paused in the header with Pause.

### Task 3: Bookings

**Files:** create `src/Bookings.jsx`; modify `src/OpsRequests.jsx`, `src/Reports.jsx`.

- [ ] Filters, search, rows, one open booking with the decision first, then calls, Timeline, List and money, Map, Chat.
- [ ] `RequestTicket` keeps only what a rider needs for finished bookings.

### Task 4: Checks and documents

- [ ] Update `qa/`, look at every screen at 320, 390 and 1280, run everything, update `CLAUDE.md`, `DESIGN.md`, the design plan and the handoff, commit.
