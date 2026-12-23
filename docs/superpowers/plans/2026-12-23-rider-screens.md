# Rider Screens Implementation Plan

> **For agentic workers:** execute natively, task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** give the rider one step on each screen, with one large button fixed at the bottom.

**Architecture:** a new `src/Rider.jsx` holds the rider's screens and reuses the forms in `src/OpsRequests.jsx`. Money totals are pure functions in `shared/earnings.js`. The server and database do not change.

**Tech Stack:** React, Vite, Leaflet, `node:test`, Playwright.

**Spec:** [DASHBOARD-DESIGN.md](../../DASHBOARD-DESIGN.md), part 1 (improvements 1, 3, 6 and 7). Approved by the owner on 23 December 2026.

## Global Constraints

- Riders must not receive customer name, phone, address, notes or pin before accepting.
- No new packages, no migration, no change of booking or money rules.
- Main button: `--red-dark`, 60px high. Other rider controls: at least 48px. Main amount: 42px.
- Nothing may scroll sideways at 320px. The admin screens do not change.

## Decisions made while planning

- A new request never replaces the screen by itself: the Accept button would appear under a thumb that is reaching for the menu. Home shows a card, and one tap opens the request.
- Navigation stays mounted, only hidden, while the rider buys or collects cash. If it were removed, the customer would lose the live position.
- Online is a button with words, not a switch, so that it is not turned off by accident.
- The third button in a trip is Directions, or List or Cash to go back. Open in Google Maps stays inside Directions.

## Review Focus

- The request is taken by another rider while it is open: say so and return Home (`qa/requests.mjs`).
- A message arrives during a trip: the Chat button shows the count (`qa/alerts.mjs`).
- The live position continues on the Buy screen (`qa/navigation.mjs`).
- A failed delivery earns nothing, and a balance below zero says PASA-BUY owes the rider (`test/earnings.test.js`, `qa/incidents.mjs`).
- Midnight in Manila, not in UTC, starts a new day (`test/earnings.test.js`).

### Task 1: Money totals

**Files:** create `shared/earnings.js`, `test/earnings.test.js`; modify `src/Operations.jsx`, `src/Remittance.jsx`.

**Produces:** `day(time): 'YYYY-MM-DD'` in Manila time; `earned(bookings, now, days): { list, pay }` where `days` 0 means all; `balance(bookings, remittances): { pending, waiting, carried, due }` in centavos.

- [ ] Write the tests: 23:59 and 00:00 Manila time, 7 days, failed bookings, shortage, negative balance. Run them; they fail.
- [ ] Implement. Use `day` in Operations and `balance` in Remittance in place of their own copies. Run them; they pass.

### Task 2: Rider screens

**Files:** create `src/Rider.jsx`; modify `src/OpsRequests.jsx`, `src/Operations.jsx`, `src/Tracking.jsx`, `src/Incidents.jsx`, `src/RequestParts.jsx`, `src/main.jsx`, `src/style.css`, `src/operations.css`.

**Produces:** `Rider` (Home, Money, History, Account, new request, trip); `useAction(request, refresh, sent)` returning `{ act, busy, error, fail }`; `RiderNavigation({ request, hidden, next })` where `next` is `{ label, run }`.

- [ ] Build the screens in the table of section 8 of the design.
- [ ] Remove the rider branches that `RequestTicket` no longer needs.

### Task 3: Browser checks and documents

**Files:** modify `qa/*.mjs` that use a rider, `DESIGN.md`, `CLAUDE.md`, `docs/DASHBOARD-DESIGN.md`, the handoff.

- [ ] Update the checks for the new screens and add the Review Focus cases. Look at every screen at 390px and 320px.
- [ ] Run all tests, the build, all 13 browser checks and Prettier. Commit.
