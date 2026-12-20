# PASA-BUY — Agent handoff

**Last updated:** 20 December 2026  
**Branch:** `main`  
**Latest verified code commit:** `f6f0268` — `feat(requests): add personal shopping request workflow`  
**Handoff commit:** the docs-only commit that updates this file (HEAD on `main`; verify with `git log -1 --oneline`)  
**Working tree after handoff commit:** clean  
**Current increment:** **Milestone 1 — Customer shopping request** complete (personal shopping homepage + structured request records). **Milestone 2 has not been started.**

---

## Read first

1. `docs/handoffs/OPENCODE-HANDOFF.md` (this file)
2. `docs/PERSONAL-SHOPPING.md` — business-model correction, architecture/data model, revised 9-milestone roadmap, proposed future migrations, open owner decisions
3. `docs/PROJECT-STATUS.md` — full takeover review, verification history, current status and revised roadmap (§12)
4. `docs/BACKUP-AND-RECOVERY.md` — backup, restore and migration recovery runbook
5. `README.md` — how to run the app and the current customer request flow

---

## A. Task completed

**Name and priority:** Milestone 1 — **Customer shopping request** (covers the owner's milestone list items 1 and 2: redesign the customer homepage around a free-form shopping request, and implement structured request records while preserving the customer's original instructions).

**Why:** The business owner changed the priority. PASA-BUY is a personal food-buying and delivery service, not a restaurant marketplace. The old product-card/catalog/cart checkout did not match the business model. This increment replaces the customer-facing experience and adds the new request model without touching the fixed delivery pricing engine or the migration history.

**What was implemented**

- **Migration 3** (`personal shopping requests`) appended in `server/migrations.js` (migrations 1 and 2 were not edited):
  - new `requests` table: `id`, `quoteId UNIQUE REFERENCES quotes(id)`, `snapshot`, generated columns `customerId`, `riderId`, `status`, `reference`;
  - indexes: `unique_request_reference`, `one_active_request` (one unfinished request per customer), `one_active_request_trip` (one unfinished request per rider, prepared for Milestone 2), `requests_status`.
- **`shared/requests.js`** — shared parser (`parseRequestText`) and limits used by both browser and server. It parses free-form lines into item rows (quantity, name), skips headings ending in `:`, and moves instruction-like lines (starting with Please/Note/Instructions/etc.) into general instructions. The original text is never rewritten.
- **`server/requests.js`** — `referenceFor`, `uniqueReference` (`PB-YYYYMMDD-XXXX`, Asia/Manila date + 4 unambiguous random chars), and `createRequest` which builds the request snapshot:
  - `kind: 'shopping'`, `reference`, `status: 'open'`, `createdAt`, `customerId`, `customerName`, contact/delivery fields, `area`, `pin`, `band`, `base`, `extras`, `fee`, `share`, `platform`, `riderPay` locked from the delivery quote's settings snapshot;
  - `food: null`, `total: null` (actual food/total must come only from the rider's later actual purchase record);
  - `request: { text (verbatim), items (structured), instructions }`;
  - `purchase: null`, `approvals: []`, `riderId: null`, `riderName: null`, `claimedAt: null`.
- **`server/app.js`**
  - Zod schemas: `requestItem` (name, qty 1–99, optional store/brand/size/flavor/instructions/alternatives; unknown fields such as prices stripped), `requestQuote`, `shoppingRequest` (quoteId, verbatim requestText, optional items, optional instructions; requires text or items).
  - `POST /api/request-quotes` (customer only): validates pin/area with existing `candidates`, calls existing `quote({ area, food: 0 }, settings, now())`, stores a delivery-only quote in `quotes` with `kind: 'request-quote'`, settings snapshot and 300-second `expiresAt`.
  - `POST /api/requests` (customer only, inside `BEGIN IMMEDIATE`): ownership lookup, idempotent retry by `quoteId`, checks quote kind/expiry/zone, uses structured items or server-side parsed items, enforces `one_active_request`, inserts request and records `events` action `request.create`. Returns `409` for expired quote, wrong quote kind, changed zone or existing active request.
  - `POST /api/requests/:id/:action`: currently only `cancel`; owner or admin, only while `open`; sets `status: 'cancelled'`, `cancelledAt`, `cancelledBy`, `cancelledByRole`; records `events` action `request.cancel`; releases the active slot.
  - `GET /api/state` now includes `requests: visibleRequests(user)`: customer gets own requests; admin gets all; rider gets open requests + own assigned requests, with `pin`, `address`, `phone`, `notes`, `customerName`, `customerId` removed from open requests; guest gets `[]`.
- **Customer frontend replaced**
  - `src/Storefront.jsx` fully rewritten: hero heading **“What would you like us to buy for you?”**, free-form `Your shopping request` textarea, live editable item rows (qty, name, remove, add another), per-item optional details (preferred store/restaurant, brand, size, flavor, special instructions, acceptable alternative), general instructions, contact number, existing Leaflet map/GPS/manual location modal and fixed-area estimate, **Send Shopping Request** action, active-request banner, Home success notice, **My requests** modal with reference, status, verbatim original text, structured items, delivery fee breakdown, and **Cancel request** while open.
  - `src/main.jsx`: cart icon/count removed; header button is now **My requests** (opens requests for signed-in customers, sign-in modal for guests).
  - `src/style.css`: new styles for the request homepage, item rows, location panel, request records and responsive layouts.
  - `src/Orders.jsx` (old catalog checkout/history) deleted.
  - `src/match.js` remains unused for now with its existing `test/matching.test.js`; legacy `/api/quotes`, `/api/orders`, `/api/order actions`, `/api/revenue`, Admin Menu tab and old rider/admin dashboards remain temporarily for legacy data and existing tests until Milestones 8–9.
- **QA scripts**
  - `qa/browser.mjs` now tests the personal shopping homepage at 1440 px and 390 px: heading, no product cards, parsed item rows, instructions extraction, map location, estimated delivery fee, guest sign-in prompt on Send.
  - `qa/customer.mjs` now tests the mobile customer journey: signup, free-form text, structured items, optional item fields, map location, Send Shopping Request, server-side verification of verbatim text/items/reference/fee, My requests modal, cancel, and a second request after cancellation.
  - `qa/ops.mjs` and `qa/accounts.mjs` were not changed and still pass against the legacy staff screens.
- **Documentation**
  - New `docs/PERSONAL-SHOPPING.md` with architecture/data model, revised 9-milestone roadmap, proposed future migrations and open owner decisions.
  - Updated `docs/PROJECT-STATUS.md`, `README.md`, `docs/BACKUP-AND-RECOVERY.md`.

---

## B. Files changed

**New files**

| File | Purpose |
|---|---|
| `shared/requests.js` | Shared free-form request parser and length limits. |
| `server/requests.js` | Request reference generation and request snapshot creation. |
| `test/requests.test.js` | 5 automated tests for parser, roles/pricing, preservation/fee lock/audit/restart, expiry/retry/cart-quote rejection, one active request and cancellation. |
| `docs/PERSONAL-SHOPPING.md` | Personal shopping architecture and revised roadmap. |

**Modified files**

| File | Change |
|---|---|
| `server/migrations.js` | Appended migration 3 `personal shopping requests` (table + indexes). |
| `server/app.js` | Request Zod schemas, `/api/request-quotes`, `/api/requests`, `/api/requests/:id/:action` (`cancel`), `visibleRequests`, `requests` in `/api/state`. |
| `src/Storefront.jsx` | Replaced catalog/cart storefront with personal shopping request homepage and My requests dialog. |
| `src/main.jsx` | Removed cart state/UI; My requests header button; Storefront props updated. |
| `src/style.css` | Added request homepage and request-history styles with responsive rules. |
| `src/Orders.jsx` | **Deleted** (old menu checkout/history). |
| `qa/browser.mjs` | Rewritten for the request homepage and map. |
| `qa/customer.mjs` | Rewritten for the mobile request journey. |
| `test/migrations.test.js` | Updated expectations for migration 3, new tables and indexes. |
| `README.md` | Describes personal shopping model, request flow, current milestone status and checks. |
| `docs/PROJECT-STATUS.md` | Milestone 1 status, verification, schema, architecture, revised roadmap and working agreements. |
| `docs/BACKUP-AND-RECOVERY.md` | Updated migration notes for migration 3 and fresh wording for rehearsal/upgrade rows. |

**Deleted files:** `src/Orders.jsx`.

**API endpoints affected**

- New: `POST /api/request-quotes`, `POST /api/requests`, `POST /api/requests/:id/cancel` (route pattern `/api/requests/:id/:action`).
- Changed response: `GET /api/state` now includes `requests` (role-filtered).
- Legacy endpoints unchanged: `/api/quotes`, `/api/orders`, `/api/orders/:id/:action`, `/api/revenue`, `/api/staff`, `/api/settings`, `/api/menu`, `/api/zones`, `/api/locate`.

**Database schema changes**

- Migration 3 only (append-only; migrations 1 and 2 untouched).
- New table `requests(id, quoteId, snapshot, customerId, riderId, status, reference)` with generated columns from `snapshot`.
- New indexes `unique_request_reference`, `one_active_request`, `one_active_request_trip`, `requests_status`.
- No existing table or row modified.

---

## C. Verification

All results below were actually executed on 20 December 2026, Windows, Node v24.15.0, Chrome installed.

| Check | Command | Result |
|---|---|---|
| Request tests | `node --test test/requests.test.js` | **5 passed, 0 failed** |
| Migration tests | `node --test test/migrations.test.js` | **7 passed, 0 failed** |
| Full automated suite | `npm test` | **30 passed, 0 failed** (api 8, migrations 7, matching 2, pricing 8, requests 5) |
| Production build | `npm run build` | **Success** — `✓ built in 764ms`; same benign `lucide-react` `"use client"` MODULE_LEVEL_DIRECTIVE warnings printed to stderr |
| Homepage browser QA | `node qa/browser.mjs` | **Passed** — desktop 1440 px and phone 390 px |
| Customer mobile journey QA | `node qa/customer.mjs` | **Passed** — signup, free-form request, item options, map, send, verbatim text/items/fee checked via API, cancel, second request |
| Staff login/custom-zone QA | `node qa/accounts.mjs` | **Passed** (legacy staff flow unchanged) |
| Staff dashboards QA | `node qa/ops.mjs` | **Passed** (legacy staff flow unchanged) |
| Screenshot review | `.superpowers/sdd/pilot/store-1440.png`, `store-390.png`, `requests.png` | Reviewed — heading, request form, item rows, location panel, request modal and mobile layout render correctly |
| Live DB backup before upgrade | `VACUUM INTO` on `data/pasa-buy.sqlite` | `backups/pasa-buy-2026-12-20T07-56-07-621Z.sqlite` — integrity `ok`; 3 users, 0 orders, 0 quotes, 0 events, config 3; migrations 1, 2 |
| Live DB upgrade on restart | restarted `node server/index.js` on port 3000 with new code | **Passed** — migrations 1, 2, 3 recorded; `requests` table and indexes present; integrity `ok`; 3 users, 0 orders, 0 requests, 3 config rows, 0 events preserved |
| Live HTTP check | `GET http://127.0.0.1:3000/` and `/api/state` | `200`; state includes `requests: []` |
| QA server restart | `node qa/serve.mjs` on port 3100 | Running new code; QA DB migrated to migration 3 (test data only) |

**Environment note:** In the Freebuff shell `PORT=0` is set in the environment, and `Number(process.env.PORT || 3000)` treats `"0"` as a random port. Start the live server with an explicit port:

```bash
PORT=3000 node server/index.js
```

`qa/serve.mjs` hardcodes port 3100 and is unaffected.

**Server state after this increment:** `node server/index.js` is running on `http://127.0.0.1:3000` (live `data/pasa-buy.sqlite`) and `node qa/serve.mjs` is running on `http://127.0.0.1:3100` (QA DB under `.superpowers/sdd/pilot/qa-db`). Restart both after backend changes.

**Known limitations of this increment**

- Only milestone 1 of the revised roadmap is implemented. Rider assignment, messaging, approvals, actual purchase recording, receipt image uploads, customer verification, final cash reconciliation, the new admin dashboard and comprehensive audit timelines are not built yet.
- The legacy catalog/menu and staff order dashboards are still in the code and API, though removed from the customer UI. `src/match.js` and its test remain as unused legacy utility. They must not be expanded; retire/replace them in Milestones 8–9 while preserving legacy historical data.
- `requests` currently only supports `cancel` while `open`. Customer can have only one active request; a new request needs the current one cancelled (completed arrives in Milestone 7).
- No request notifications besides 7-second polling; no pagination for `requests`; no view yet for riders/admin in the UI (data is exposed through `/api/state` for future screens).
- `food`/`total` are intentionally `null` at request time; no legacy `revenue` calculation includes requests yet (Milestone 7).
- Pre-existing issues in `docs/PROJECT-STATUS.md` §6–§8 remain open unless superseded.

---

## D. Git checkpoint

- **Branch:** `main`
- **Feature commit:** `f6f0268` — `feat(requests): add personal shopping request workflow`
- **Handoff commit:** the docs-only commit containing this file (`docs: refresh agent handoff for shopping request milestone`); it is HEAD after committing. Verify with `git log --oneline -3`.
- **Working tree:** clean after the handoff commit.
- **History:**
  - `5076255` — `chore: baseline PASA-BUY pilot as verified from Codex session`
  - `ab07243` — `fix: allow a rider only one active delivery at a time`
  - `3b5225f` — `docs: add takeover review, verification report and roadmap`
  - `a8afc28` — `feat(db): introduce versioned migration framework`
  - `991fe8e` — `docs: add OpenCode handoff for priority 1`
  - `f6f0268` — `feat(requests): add personal shopping request workflow`
  - next — `docs: refresh agent handoff for shopping request milestone`
- No secrets, env files, databases, backups, `dist/`, `node_modules/`, `.superpowers/` or test data are tracked. The local pre-upgrade backup is git-ignored at `backups/pasa-buy-2026-12-20T07-56-07-621Z.sqlite`.

---

## E. Remaining work

### Next exact task — Milestone 2: Rider assignment and request acceptance

**Current state after `f6f0268`:**

- `requests` table exists with generated `customerId`, `riderId`, `status`, `reference` and unique partial index `one_active_request_trip`.
- Request statuses currently used: `open`, `cancelled`. The request snapshot has `riderId: null`, `riderName: null`, `claimedAt: null`, and `purchase: null`, `approvals: []` reserved for later milestones.
- `GET /api/state` already returns `requests` for riders (open + assigned, with contact/pin/customer identity redacted for open requests) and all requests for admins.
- `src/Operations.jsx` / `src/OpsOrders.jsx` still render legacy `orders` only. There is no rider request queue UI and no request accept/reject endpoint yet.
- `POST /api/requests/:id/:action` currently handles only `cancel` (owner or admin while `open`).

**What to build (suggested, follow the existing architecture and update docs/handoff):**

1. Add request acceptance/rejection actions to the request state machine in `server/app.js` (or a small `server/requestState.js` helper if clearer), inside `BEGIN IMMEDIATE`, with strict role/ownership checks:
   - rider accepts an `open` request → `status: 'claimed'`, set `riderId`, `riderName`, `claimedAt`; enforce one active request per rider (API check + existing `one_active_request_trip` index); reject if rider already has an active request; reject claiming own/non-open request; `409` with clear message on conflicts.
   - rider rejects/declines an open request → record the rejection without assigning the rider. Decide safe representation: either an append-only `rejections` list on the request snapshot (riderId/riderName/rejectedAt) so the same rider does not see it as available again, or a separate table (append migration 4 if needed). Do not allow a rider to reject an already assigned request. Record an audit event (`request.reject` or similar).
   - customer can cancel only while `open`; admin can still cancel while `open`. Assignment should release on cancellation/completion per existing pattern.
2. Rider request queue UI:
   - New rider dashboard view for shopping requests (may extend `src/Operations.jsx` / new component) showing available `open` requests with: reference, full requested items and quantities, customer instructions, delivery destination (redacted until accepted), estimated delivery fee, request date/time. Do not show customer contact, pin/address details or customer identity before acceptance (server already redacts open requests; keep it that way).
   - Accept and Reject buttons; clear error messages from server (e.g., active delivery conflict).
   - Active assigned request panel showing the full request details, accepted time, customer/delivery details as appropriate for next milestones; avoid claiming legacy orders mixed with requests unless explicitly intended.
   - Keep legacy rider order UI working for existing tests (`qa/ops.mjs` uses legacy order flow). Do not break `qa/ops.mjs` or legacy API tests.
3. Admin visibility (minimal for this milestone; full admin dashboard is Milestone 8): admin `/api/state` already returns all requests; optionally show a read-only request count/list in admin Orders tab only if low risk. Do not implement full admin workflow yet.
4. Audit events: record accept/reject with actor, timestamp, request snapshot in `events` (e.g., `request.accept`, `request.reject`). Keep existing `request.create` / `request.cancel`.
5. Tests (new `test/requests.test.js` additions or a separate test file):
   - guest/customer/admin cannot accept/reject as rider (`403`); rider cannot accept cancelled/already claimed request (`409`); rider with active request cannot accept second (`409`); acceptance sets riderId/riderName/claimedAt/status claimed and records event; cancelling after acceptance rules as decided (customer/admin only where allowed); rejection hides request from that rider or records rejection as designed and does not assign; one active trip index still holds; persistence across restart; `/api/state` visibility/redaction for rider/admin/other customers.
   - Update QA scripts: add rider request acceptance path to browser/customer QA or new QA script (e.g., `qa/requests.mjs`) using the QA server/DB; keep existing four scripts passing.
6. Documentation: update `docs/PERSONAL-SHOPPING.md` (Milestone 2 status), `docs/PROJECT-STATUS.md`, `README.md`, and refreshed `docs/handoffs/OPENCODE-HANDOFF.md`. Commit code/tests/docs as one feature commit, then a docs handoff commit; stop and report before Milestone 3.

**Acceptance criteria for Milestone 2:**

- Rider sees available personal shopping requests with reference, full requested items/quantities, instructions, destination (privacy-safe before acceptance), estimated delivery fee and request date/time.
- Rider can accept or reject; one active delivery per rider is enforced by API and database; acceptance assigns rider and transitions to `claimed`; events recorded; stale/duplicate/invalid actions rejected with clear `4xx` messages.
- Customer and admin visibility rules preserved; no regression in existing tests, legacy QA, build or migration history.
- Automated tests + browser QA + build pass; docs and handoff refreshed; committed.

### Later milestones (in order; full detail in `docs/PERSONAL-SHOPPING.md`)

3. **Private, order-specific messaging** — migration 4 for messages/attachments; only customer, assigned rider and authorised admin; text + private validated image uploads; polling first; UI + tests.
4. **Customer approval for unavailable items, substitutions and price changes** — explicit proposals with IDs, no silent substitutions, approval before purchase where required; audit + UI + tests.
5. **Actual purchase recording and receipt image uploads** — actual items, quantities, unit prices, line totals, food subtotal, unavailable items, approved substitutions, receipt reference + photo, optional item photos; separate from original request; private storage; tests.
6. **Customer verification of actual purchased items** — itemised actual purchase view, contact rider, report issue, verify; audit + UI + tests.
7. **Final cash collection, change and reconciliation** — final total = actual food + delivery fee + extras; cash/change; completion; separate food reimbursement/delivery/extras/platform/rider payout/cash; completed-only revenue includes requests; tests.
8. **Admin dashboard for request and purchasing workflow** — requests queue/monitoring, evidence, messaging oversight, disputes, customer/rider management, financial summary/export; retire/separate legacy menu/order screens; UI + tests + QA.
9. **Comprehensive audit trails** — standard event taxonomy for all financial/order-status changes, append-only, authorised timeline view, retention/redaction; tests.

### Outstanding risks / open questions

- Business decisions listed in `docs/PERSONAL-SHOPPING.md` §4 remain open: platform share/extras allocation (default 0%), failed-delivery/unpaid policy, cancellation after assignment/purchase, definition of material price change, whether same/lower prices need approval, request edit/cancel limits, image limits/retention, rider cash limits, multiple-store charge handling, privacy/retention, online payment.
- Legacy issues in `docs/PROJECT-STATUS.md` §6–§8 remain for the legacy flow (admin config last-write-wins, unpaginated state, PII in events, security hardening gaps, etc.).
- Existing live DB had 3 users (not 2) at backup time; no orders/quotes/events/requests. QA DB contains test users/orders from QA runs; never copy QA data to live.

---

## F. Ready-to-copy Codex continuation prompt

Copy the block below when continuing in Codex.

```text
You are taking over PASA-BUY on branch `main` after Milestone 1 was completed by Freebuff. Continue the existing project; do not rebuild it.

PROJECT AND BUSINESS MODEL
- PASA-BUY is a personal food-buying and delivery service, not a restaurant marketplace.
- The customer describes what they want. The customer must not choose a restaurant, browse a catalog, use a cart, or know product prices before submitting.
- A rider accepts the request, communicates privately with the customer, buys the items with personal funds, records the actual purchase and receipt evidence, and delivers.
- The customer pays on delivery: the actual purchase cost from the rider's recorded details + the fixed delivery fee + applicable additional charges. Food is reimbursement, never platform revenue.
- The original request and the actual purchase record must remain separate. Substitutions and material price changes require explicit customer approval. Never substitute silently.
- Preserve the 28 fixed service-area delivery rates, Asia/Manila day/night schedule (06:00/18:00 defaults), exact 300-second quote validity, six additional charges, integer centavos and the existing platform-share formula (default 0%).
- Every order has its own private conversation among the customer, assigned rider and authorised admins.
- Do not implement all milestones at once. Implement ONE logical milestone at a time, with automated tests, a Git commit, updated docs, and a refreshed docs/handoffs/OPENCODE-HANDOFF.md, then stop and report.

REPOSITORY AND VERIFIED STATE
- Project folder: D:\PASA-BUY. Branch: `main`.
- Latest verified code commit: f6f0268 — `feat(requests): add personal shopping request workflow`.
- After it there is a docs-only handoff commit updating docs/handoffs/OPENCODE-HANDOFF.md (check `git log --oneline -4` and `git status`).
- Automated tests: 30/30 pass via `npm test` (api 8, migrations 7, matching 2, pricing 8, requests 5), Node v24.15.0.
- Build: `npm run build` succeeds (prints benign lucide-react "use client" warnings to stderr).
- Browser QA passed: `node qa/browser.mjs`, `node qa/customer.mjs`, `node qa/accounts.mjs`, `node qa/ops.mjs`. The last three need `node qa/serve.mjs` on port 3100 (QA DB under .superpowers/sdd/pilot/qa-db/). `qa/browser.mjs` and `qa/customer.mjs` test the new personal shopping request flow; `qa/accounts.mjs` and `qa/ops.mjs` test legacy staff screens.
- Live server: `PORT=3000 node server/index.js` on http://127.0.0.1:3000 using `data/pasa-buy.sqlite`. In the shell `PORT=0` may be set by the environment, so always pass PORT explicitly. Always take a `VACUUM INTO` backup before restarting on new migrations (docs/BACKUP-AND-RECOVERY.md).
- Migrations 1–3 are applied and verified. Migration 3 (`personal shopping requests`) is in server/migrations.js and creates `requests` with generated columns customerId, riderId, status, reference and indexes unique_request_reference, one_active_request, one_active_request_trip, requests_status.
- Request snapshot has: kind 'shopping', reference (PB-YYYYMMDD-XXXX), quoteId, customer/delivery fields, locked fee/share/platform/riderPay, food: null, total: null, request: { text (verbatim), items (structured), instructions }, purchase: null, approvals: [], riderId/riderName/claimedAt null, status 'open'. Only `cancel` action exists so far.
- New endpoints: POST /api/request-quotes, POST /api/requests, POST /api/requests/:id/:action (`cancel` only). GET /api/state includes role-filtered `requests` (rider open requests have pin/address/phone/notes/customerName/customerId removed). New files: shared/requests.js, server/requests.js, test/requests.test.js, docs/PERSONAL-SHOPPING.md.
- Customer UI: src/Storefront.jsx is now the personal shopping request homepage ("What would you like us to buy for you?") with parsed structured item rows, optional per-item fields, map/delivery quote, Send Shopping Request and My requests modal. src/main.jsx has a My requests button; cart removed; src/Orders.jsx deleted. Legacy menu/admin/rider UI and legacy order APIs still exist for legacy data and tests; do not expand them; retire/replace in Milestones 8–9.

READ THESE FIRST
1. docs/handoffs/OPENCODE-HANDOFF.md
2. docs/PERSONAL-SHOPPING.md (architecture, revised roadmap, proposed future migrations, open owner decisions)
3. docs/PROJECT-STATUS.md (especially §12 revised roadmap and §13 working agreements)
4. docs/BACKUP-AND-RECOVERY.md
5. README.md
Then run `git status`, `git log --oneline -8`, `npm test`, and `npm run build` to confirm the baseline yourself.

EXACT NEXT TASK — Milestone 2: Rider assignment and request acceptance
Current state: requests are created as `open` by customers; riders have no request queue UI or accept/reject action yet; GET /api/state already returns role-filtered requests to riders and admins (privacy redaction for open requests is already done).
Build:
1. Add rider accept/reject actions for shopping requests (POST /api/requests/:id/:action or a clean state helper) inside BEGIN IMMEDIATE with strict role/ownership checks:
   - accept an `open` request as a rider -> status `claimed`, set riderId/riderName/claimedAt, enforce one active request per rider (API check + existing one_active_request_trip partial unique index), reject with 409 clear message when rider already has an active delivery; record audit event (e.g. request.accept).
   - reject/decline an open request as a rider without assigning; ensure it is not offered to that rider again (decide and document a simple append-only representation/rejections list or a new migration if truly needed); record audit event; do not allow rejecting assigned/cancelled requests.
   - keep customer/admin cancel while `open`; define/document whether admin can cancel assigned requests (record decision; do not silently change legacy orders).
2. Add a rider request queue/dashboard view: available requests with reference, full requested items and quantities, customer instructions, delivery destination (privacy-safe until accepted), estimated delivery fee, request date/time; Accept/Reject controls; active assigned request panel with full details. Keep server-side privacy redaction for open requests. Do not break legacy rider/admin screens or qa/ops.mjs and qa/accounts.mjs.
3. Minimal admin visibility only if low risk (full admin request dashboard is Milestone 8).
4. Tests: roles and ownership checks, accept/reject transitions, one-active-trip enforcement, duplicate/stale action 409, audit events, restart persistence, state visibility/redaction; update/add QA script for rider acceptance using isolated QA DB; run full `npm test`, `npm run build`, all QA scripts.
5. Update docs/PERSONAL-SHOPPING.md (mark Milestone 2), docs/PROJECT-STATUS.md, README.md and docs/handoffs/OPENCODE-HANDOFF.md. Commit code/tests/docs as a meaningful feature commit (with the project footer), then a docs-only handoff commit; leave working tree clean; stop and report before Milestone 3.

MUST NOT BE BROKEN OR REWRITTEN
- Migrations 1, 2 and 3 and their checksums; append new numbered migrations only. Never edit/reorder/delete shipped migrations.
- Pricing engine and rules: 28 fixed area day/night rates, Asia/Manila 06:00/18:00 schedule, exact 300-second quote expiry, six charges, integer centavos, `platform = round(fee × share / 100)`, `riderPay = fee − platform`, food is reimbursement, completed-only revenue, quote-time settings snapshots.
- Existing auth/RBAC: roles customer/rider/admin, Argon2id, HttpOnly SameSite=Strict cookies, origin check, rate limits, role/ownership checks on every route.
- Request invariants: one active request per customer, one active request per rider (db index), original `request.text` verbatim, `request.request` immutable, food/total null until actual purchase, never substitute silently.
- Legacy features/tests until Milestones 8–9 replace them: existing API and all existing tests must keep passing; do not remove legacy data or features without a migration path.
- Security/privacy: rider offers must not expose customer contact/pin/address before assignment; free-form request text is untrusted and must be escaped in UI; no secrets/data/backups/dist/.superpowers committed.

STRICT RULES
- Work on ONE milestone at a time; stop and report after Milestone 2 with updated handoff and a ready-to-copy Codex continuation prompt for Milestone 3.
- Use isolated temp/QA databases for tests; never mutate data/pasa-buy.sqlite with test data. Back up live DB before migrations (`VACUUM INTO`).
- Never reset Git, force-push, or discard user changes. Never invent unresolved business/financial rules; record open owner decisions in docs/PERSONAL-SHOPPING.md §4.
- Keep all money integer centavos, all business time Asia/Manila, all pricing/role checks on the server.
```
