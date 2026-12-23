# PASA-BUY — Takeover review, verification and roadmap

**Date:** 20 December 2026  
**Scope:** Full inspection of the Codex-built pilot, independent verification, gap analysis against `PASA-BUY-Blueprint.md`, the OpenCode incremental fixes (one-trip rule, versioned migrations), and the business-model correction to a personal shopping and rider-purchasing platform (Milestone 1). Revised roadmap: `docs/PERSONAL-SHOPPING.md` and section 12.

---

> **Update, 23 December 2026 (rider directions):** riders get the next turn, spoken directions and a map that follows them, inside PASA-BUY. It is not yet tested on a phone. No migration, and 83 tests pass.
>
> **Update, 23 December 2026 (Stage 7, preparation):** a health check for an outside monitor, a script that starts PASA-BUY by itself (not switched on) and the [go-live checklist](GO-LIVE.md). There is no permanent address yet, and 82 tests pass.
>
> **Update, 22 December 2026 (Stage 6):** customers can report a problem and the admin answers it, the admin can pause the service or set opening hours, and the support contact shows even when the server is down. Migration 10 is new, and 81 tests pass.
>
> **Update, 22 December 2026 (Stage 5):** riders go online and offline, everyone on a booking gets alerts (also with the app closed, over HTTPS), and chat has an unread mark and one-tap replies. The app can be installed on a phone. Migration 9 is new, and 79 tests pass.
>
> **Update, 22 December 2026 (Stage 4):** the unsent request is kept on the phone, lost replies are repeated safely and count once, and the app uses less data. Migration 8 is new, and 74 tests pass.
>
> **Update, 22 December 2026 (Stage 3):** rider and customer management, suspend and block, password reset codes, calling the rider, longer sign-in, and customer details hidden from riders after 24 hours. Migration 7 is new, and 71 tests pass.
>
> **Update, 22 December 2026 (Stage 2):** every booking can now end: failed deliveries with rider repayment, cancellation requests, rider changes, a food limit and warnings for unclaimed or stuck bookings. Migration 6 is new, and 66 tests pass.
>
> **Update, 22 December 2026 (Stage 1):** daily backups with an encrypted second copy, an error log, browser security headers and a sign-in limit per account are in place, and 59 tests pass. This replaces what sections 7 to 10 say about manual backups, missing headers and missing logging.
>
> **Update, 22 December 2026 (later):** customers pin the store as well as the delivery location, the item list follows the typed text, riders navigate in the app, customers see the rider's live location, and 51 tests pass. The distance fee waits for [owner decisions](DISTANCE-FEE-DECISIONS.md).
>
> **Update, 22 December 2026:** the full request journey through remittance is implemented (migration 4), and the platform share is 25% (migration 5). [PERSONAL-SHOPPING.md](PERSONAL-SHOPPING.md) sections 2.7 and 3 are the current status and replace sections 5 and 12 below. Verified: 41/41 tests, build, and six browser QA scripts including `qa/requests.mjs` and `qa/pins.mjs`. Corrections: proxy support now exists through `TRUST_PROXY` (section 7, item 1), and SQLite foreign keys are on by default in `node:sqlite` (section 8). The rest of this file is the 20 December review.

## 1. Executive summary

The existing PASA-BUY pilot is a working, coherent single-host COD application. It was **not** rebuilt. It uses Node 24 + Fastify 5 + built-in SQLite + React 19 + Vite 8 + Leaflet, keeps all money in integer centavos, and owns pricing, permissions and order state on the server.

- **Verified:** all 17 original automated tests pass, the Vite production build succeeds, and all four browser QA scripts pass on a real Chrome browser at phone and desktop widths.
- **Verified:** the live database (`data/pasa-buy.sqlite`) is clean: 2 seeded staff accounts, 16 sample menu items, default settings, 0 orders, 0 quotes.
- **Found and fixed:** a rider could claim several active deliveries at once. The blueprint requires at most one active trip per pilot rider. This is now enforced by an API guard and a database unique index, with a new API test (suite now 18 tests).
- **Found:** gaps between the Codex summary and the actual implementation, most notably there is **no customer management**, rider management is **create + list only**, there is **no restaurant/merchant entity** (only a `shop` text field on menu items), receipt evidence is a **text reference only**, and there are no merchant, kitchen, dispatcher or finance roles. Details are in section 5.
- **Repository:** there was no Git repository. A local repository was initialised on branch `main` with a baseline commit of the verified Codex code before any change (`5076255`), followed by the fix commit (`ab07243`).
- **Priority 1 complete (versioned migrations):** SQLite schema changes now run through `server/migrations.js` with a `schema_migrations` history table, checksums and per-migration transactions. Legacy and fresh databases both upgrade safely; backup and recovery procedures are in `docs/BACKUP-AND-RECOVERY.md`; 7 new migration tests bring the suite to **25/25**. The latest handoff is `docs/handoffs/OPENCODE-HANDOFF.md`.
- **Milestone 1 complete (personal shopping request):** the business owner corrected the model to personal food buying and delivery. Migration 3 adds the `requests` table (immutable original request + structured items, locked fixed-area delivery fee, `food`/`total` null until the rider's actual purchase, separate `purchase` and `approvals` fields, one active request per customer, audit events). The customer homepage now asks **“What would you like us to buy for you?”** with a free-form request form, parsed structured item rows, map location and fixed delivery quote, and a My requests history. Catalog, cart and menu checkout are removed from the customer UI. The legacy order API and staff screens remain temporarily for legacy data and tests. Suite is now **30/30**; build and all four browser QA scripts pass. Revised roadmap: `docs/PERSONAL-SHOPPING.md` and section 12.

---

## 2. Verification performed

Environment: Windows, Node v24.15.0, Chrome installed, `npm ls --depth=0` clean (all dependencies installed).

| Check | Command | Result |
|---|---|---|
| Automated tests (before changes) | `npm test` | **17/17 pass** |
| Production build | `npm run build` | **Pass** (Vite emits two harmless `lucide-react` "use client" directive warnings) |
| Staff dashboard browser QA | `node qa/ops.mjs` | **Pass** — approval, wait, volume, fees, COD change, completed-only revenue, CSV, menu CRUD, rider onboarding, 360–1340 px layouts |
| Storefront search/map QA | `node qa/browser.mjs` | **Pass** at 1440 px and 390 px |
| Storefront with live OpenStreetMap tiles | `$env:LIVE_TILES='1'; node qa/browser.mjs` | **Pass** |
| Staff login/custom-zone QA | `node qa/accounts.mjs` | **Pass** |
| Customer mobile journey QA | `node qa/customer.mjs` | **Pass** — signup, pin, quote, order, price approval, completed receipt download, address reuse, revenue reconciliation |
| Automated tests (after fix) | `npm test` | **18/18 pass** |
| Browser QA after fix | `qa/ops.mjs`, `browser.mjs`, `accounts.mjs`, `customer.mjs` | **All pass** |
| Migration tests (Priority 1) | `node --test test/migrations.test.js` | **7/7 pass** — fresh DB, legacy upgrade + app login, existing-index adoption, duplicate-trip conflict + recovery, rollback/retry, drift/tamper guards, duplicate-execution prevention |
| Full suite (Priority 1) | `npm test` | **25/25 pass** |
| Production build (Priority 1) | `npm run build` | **Pass** |
| Live DB upgrade on restart | restarted `server/index.js` and `qa/serve.mjs` after a `VACUUM INTO` backup | **Pass** — both databases adopted migrations 1–2, row counts preserved, `integrity_check` ok |
| Browser QA (Priority 1) | `qa/ops.mjs`, `browser.mjs`, `accounts.mjs`, `customer.mjs` | **All pass** |
| Request tests (Milestone 1) | `node --test test/requests.test.js` | **5/5 pass** — parser, role checks and pricing, verbatim text/structured items/fee lock/audit/restart, expiry/retry/cart-quote rejection, one active request with cancellation |
| Full suite (Milestone 1) | `npm test` | **30/30 pass** (api 8, migrations 7, matching 2, pricing 8, requests 5) |
| Production build (Milestone 1) | `npm run build` | **Pass** (`✓ built in 764ms`; same benign lucide-react `"use client"` warnings) |
| Customer request QA (Milestone 1) | `node qa/browser.mjs` | **Pass** at 1440 px and 390 px — new homepage, no product cards, parsed items, map, guest sign-in prompt |
| Customer mobile journey QA (Milestone 1) | `node qa/customer.mjs` | **Pass** — signup, free-form request, item options, map, request sent, verbatim text/structured items/fee checked in API, My requests, cancel, second request |
| Staff QA regression (Milestone 1) | `node qa/ops.mjs`, `node qa/accounts.mjs` | **Pass** — legacy staff dashboards and custom zones unchanged |
| UI inspection (Milestone 1) | screenshots `.superpowers/sdd/pilot/store-1440.png`, `store-390.png`, `requests.png` | Reviewed — heading, form, parsed rows, location panel, request modal and mobile layout render correctly |

Additional independent probes (throwaway scripts, no project files changed):

- Two different quotes submitted concurrently by the same customer → one `200`, one `409` (only one active COD order).
- Cross-customer order action → `403`.
- Forged `fee`/`total`/`share`/`platform` fields on a quote request → stripped; fee is server-computed (`4500`).
- Invalid settings (`share: 101`) → `400`, stored settings unchanged.
- Rider `/api/revenue` → `403`; admin → `200`.
- Simple concave (L-shaped) admin boundary → accepted; bow-tie / repeated / collinear shapes → rejected (covered by tests).
- **Rider claiming two orders while holding one active delivery → previously `200` for both; now `409` with a clear message (fixed).**

All 28 tariffs × day/night (56 prices), Manila cutoffs, wraparound schedules, exact 300-second expiry, all six charges, the ₱1,770 → ₱1,785 all-trigger fixture, and polygon resolution (holes, MultiPolygon, shared boundaries, ambiguous names) are covered by `test/pricing.test.js`.

---

## 3. Repository and working tree

- **Before takeover:** no `.git` directory (`fatal: not a git repository`), as the Codex plan noted ("No repository exists for commits").
- **Initialised now:** branch `main`.
  - `5076255` — baseline of the verified Codex code (source, tests, QA scripts, docs, public assets, build config).
  - `ab07243` — one-active-delivery-per-rider fix (`server/app.js`, `server/db.js`, `test/api.test.js`, `README.md`).
  - `3b5225f` — this takeover report and roadmap.
  - Priority 1 — `feat(db): introduce versioned migration framework` (exact hash and files in `docs/handoffs/OPENCODE-HANDOFF.md`).
  - Milestone 1 — `feat(requests): add personal shopping request workflow` (code, migration 3, tests, QA scripts, architecture/roadmap, README, this report) followed by a docs handoff commit; exact hashes are in `docs/handoffs/OPENCODE-HANDOFF.md`.
- **Ignored:** `node_modules/`, `data/`, `dist/`, `.superpowers/`, `backups/`, `.env*`, `*.sqlite*`, `*.log` (project `.gitignore`). `outputs/` and the stray Obsidian vault `PASA-BUY/` are excluded only in `.git/info/exclude` because they are not part of the app.
- **Not tracked on purpose:** `data/` (SQLite database and plaintext staff credentials `data/accounts.txt`), `.superpowers/sdd/pilot/qa-db/` (QA database with its own accounts).
- **Running processes:** `node server/index.js` on port 3000 (live `data/pasa-buy.sqlite`) and `node qa/serve.mjs` on port 3100 (QA database). Both are restarted on the current code after each backend change; confirm with `netstat`/process list if unsure.

### Schema after Milestone 1

Tables: `users`, `sessions`, `config`, `quotes`, `orders`, `requests` **(new in migration 3)**, `events`, `schema_migrations`.

`schema_migrations(id INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, appliedAt INTEGER NOT NULL)` records every executed migration version, its name, the SHA-256 checksum of its definition and when it ran.

Indexes:
- `one_active_cod` — unique partial index on `orders(customerId)` where status is not `completed`/`cancelled` (created by migration 1).
- `one_active_trip` — unique partial index on `orders(riderId)` where `riderId IS NOT NULL` and status is not `completed`/`cancelled` (created by migration 2). A cancelled or completed delivery releases the slot.
- `unique_request_reference` — unique index on `requests(reference)`.
- `one_active_request` — unique partial index on `requests(customerId)` where status is not `completed`/`cancelled` (migration 3).
- `one_active_request_trip` — unique partial index on `requests(riderId)` where `riderId IS NOT NULL` and status is not `completed`/`cancelled` (migration 3, ready for rider assignment).
- `requests_status` — index on `requests(status)`.

**Migration framework (Priority 1):** `server/migrations.js` owns an append-only list of migrations (`id`, `name`, optional `before(db)` preflight, `sql`). `openDatabase` calls `runMigrations(db)` after setting WAL/busy timeout and before seeding config or staff. Each pending migration runs in its own `BEGIN IMMEDIATE` transaction together with its `schema_migrations` insert; a failure rolls the migration back completely, records nothing, and stops startup with `Migration <id> (<name>) failed and was rolled back: <reason>`. Applied migrations are verified against their stored checksums and ids on every start (edited definitions, unknown ids and non-contiguous history are refused). Migration 2's preflight refuses to create the trip index while any rider holds two unfinished orders, naming the rider and order ids so they can be resolved explicitly. Migration 3 (`personal shopping requests`) adds the `requests` table and its indexes; it is additive and preserves every existing row.

Project databases were upgraded in place on restart (QA `pilot.sqlite` during Milestone 1; the live database records migrations 1–2 from Priority 1 and applies migration 3 on its next restart). See `docs/BACKUP-AND-RECOVERY.md` for backup, restore and migration-failure procedures.

---

## 4. Architecture as implemented

- **Backend:** `server/app.js` (Fastify routes, auth, validation), `server/pricing.js` (tariffs, time bands, charges, area resolution), `server/orders.js` (legacy order state machine and allocation), `server/requests.js` (request reference and personal shopping request record), `shared/requests.js` (free-form text parser shared by browser and server), `server/db.js` (SQLite connection, password hashing, seeded start), `server/migrations.js` (versioned schema migrations 1–3), `server/sqlite.js` (transaction helper re-exported by `db.js`), `server/index.js` (entry point; `HOST` default `127.0.0.1`, `PORT` default `3000`).
- **Frontend:** `src/main.jsx` (shell, auth modal, 7-second polling, My requests button), `src/Storefront.jsx` (personal shopping request homepage, structured item rows, location panel, My requests modal), `src/Map.jsx` (Leaflet pin picker, GPS, manual coordinates, zone editor), `src/Operations.jsx`, `src/OpsOrders.jsx`, `src/OpsSettings.jsx` (legacy admin and rider dashboards, unchanged in Milestone 1), `src/match.js` (unused legacy helper with existing test), `src/ui.jsx`. `src/Orders.jsx` (old menu checkout/history) was removed.
- **Data model:** snapshot-oriented SQLite. `quotes` stores quote JSON plus a settings snapshot (including delivery-only `kind: 'request-quote'` rows); `orders` stores legacy order JSON with generated columns for `customerId`, `riderId`, `status`; `requests` stores shopping request JSON with generated columns for `customerId`, `riderId`, `status`, `reference`; `events` appends an immutable actor/action/snapshot audit row for every mutation (`request.create`, `request.cancel` added); `config` holds `settings`, `menu`, `zones`.
- **Auth:** Argon2id via `node:crypto` (19 MiB, 2 passes, per-user salt), 256-bit random session tokens, HttpOnly `SameSite=Strict` cookies (24 h), origin check on mutating requests, rate limit (20/min) on register/login/staff creation.
- **API surface:** `POST /api/register`, `POST /api/login`, `POST /api/logout`, `GET /api/state`, `POST /api/locate`, `POST /api/request-quotes`, `POST /api/requests`, `POST /api/requests/:id/:action` (`cancel` only so far), plus legacy `POST /api/quotes`, `POST /api/orders`, `POST /api/orders/:id/:action` (`claim`, `arrive`, `cancel`, `purchase`, `approve`, `reject`, `deliver`, `wait`, `volume`, `confirm-wait`), admin-only `GET/POST /api/staff`, `PUT /api/settings`, `PUT /api/menu`, `GET/PUT /api/zones`, `GET /api/revenue`.
- **Request lifecycle (Milestone 1):** `open → cancelled` (owner or admin while `open`). `claimed`, `approval`, `purchased`, `completed` are reserved for milestones 2–7. `GET /api/state` returns role-filtered `requests`; open requests shown to riders have contact details and pin removed.
- **Legacy order lifecycle:** `open → claimed → arrived → (approval → arrived) → purchased → completed`, plus `cancelled`. Customer may cancel only `open`; admin may cancel `open`/`claimed`/`arrived`/`approval`; nothing can cancel `purchased`.
- **Sample data:** 16 items across 3 shops (Bun & Co., Dough District, Kusina Trento), 12 sample photos, 17 imported polygons covering 18 of the 28 tariff names.

---

## 5. Feature status

**Business-model update (Milestone 1):** the customer-facing catalog, search, cart and menu checkout described in the legacy bullet below are superseded and removed from the customer UI. The legacy order API and staff screens remain temporarily for historical pilot data and existing tests until milestones 8–9 retire them. New customer work goes into the `requests` workflow described in `docs/PERSONAL-SHOPPING.md`.

### 5.1 Completed and verified

**Customer — personal shopping request (Milestone 1, current UI)**
- Customer registration and login (role escalation blocked; unknown fields stripped), logout with session revocation.
- Homepage heading **“What would you like us to buy for you?”** with a free-form request textarea, auto-parsed editable item rows (quantity, item name) and per-item optional fields: preferred store/restaurant, brand, size, flavor, special instructions, acceptable alternative.
- Server stores the original text verbatim in `request.text` and the structured rows in `request.items`; unknown forged fields such as prices/fees/totals are stripped; requests do not depend on the menu catalog.
- Delivery location uses the existing Leaflet map, GPS, manual coordinates, address/notes and fail-closed area resolution; delivery fee uses the existing fixed-area day/night pricing and a 300-second quote (`POST /api/request-quotes`) locked into the request.
- **Send Shopping Request** creates a `requests` record with reference `PB-YYYYMMDD-XXXX` inside a transaction, writes a `request.create` audit event, and returns idempotently for a repeated quote. One active request per customer is enforced by `one_active_request`.
- **My requests** modal shows reference, status, original request text, structured items, instructions, delivery address and fee breakdown; customer or admin can cancel while `open`, which writes `request.cancel` and releases the active slot.
- Guests and staff cannot use request endpoints; guests are prompted to sign in from the form. Open requests visible to riders in `/api/state` have contact details, pin and customer identity removed until assignment.

**Legacy catalog/cart/checkout (API retained; removed from customer UI)**
- Customer registration and login (role escalation blocked; unknown fields stripped), logout with session revocation.
- Search-first ordering: multi-line and paste support (newlines converted to commas), leading quantities, plural normalisation, prefix matching against menu names/categories, per-shop groups ranked by coverage then lowest item price, unavailable/missing requests flagged.
- Food item and quantity entry, cart per shop with active-shop selection for checkout, other shops' items kept in the bag.
- Interactive Leaflet map, tap-to-place and draggable pin, “Use my location” GPS, manual coordinate entry, “Use last delivery address”.
- Server-side area resolution with fail-closed behaviour for unmapped or ambiguous pins; explicit choice for Crossing Cuevas vs Centro Cuevas.
- Automatic delivery quotation (day/night band, base rate, extras, total), five-minute lock with server-synchronised countdown, refresh after expiry.
- Checkout with contact number, address and notes; single active COD order; identical quote retry returns the same order.
- Customer approval/rejection of higher purchase prices with per-proposal identifiers (stale decisions rejected).
- Order history with status polling, itemised breakdown, live cash/change on completed orders, receipt download (`.txt`), cancel while `open`.

**Rider**
- Login with admin-provisioned accounts.
- Open offers with contact details, pin, notes, customer name and customer ID stripped until claimed.
- Claim (now limited to one active delivery), arrive at shop.
- Bill check with per-unit actual prices; lower or equal prices recorded immediately with a receipt reference; any higher unit price creates a customer approval request before payment can be recorded.
- Big Volume mark (rider or admin), wait-fee request only after more than 30 minutes at the shop, admin confirmation, once-only guards.
- Delivery with cash tendered and change calculation, completed-only history, tap-to-call, Google Maps directions link.
- Client-side earnings summary: rider pay, cash to recover, food recovered, net COD collected, platform share shown separately.

**Administrator**
- Seeded admin login; admin-only routes enforced server-side.
- Orders queue with confirm-wait, add big volume, cancel unpurchased orders, full customer/order details.
- Revenue view restricted to completed orders, Philippine calendar date filters (all, today, 7/30 days, custom range with validation), metrics for platform revenue, rider pay, food recovery and net COD, CSV export limited to UUIDs, dates and numeric amounts.
- Delivery fee settings: 28 × day/night rates, platform share %, day/night start times, rain flag, six charge enable switches and amounts, remote-area flags; stale-form protection in the UI; audit event recorded on change.
- Custom delivery boundaries on a map (one per tariff, precedence inside the boundary, undo/clear, simple-ring validation).
- Menu CRUD with search, photo picker, availability toggle, deletion confirmation, stale-edit protection.
- Rider onboarding (create + list).

**Pricing engine**
- All 28 destinations with day/night centavo tariffs; Asia/Manila bands with 06:00/18:00 defaults and configurable wraparound; exact 300-second lock; Rainy Day, Separate Store/Shop, Big Volume, Long Waiting Time (> 30:00 only, once), Online Payment Above ₱1,000 (food only, strictly above), Remote Areas / Rough Roads; settings validation; strict input typing.
- Allocation: `platform = round(fee × share / 100)`, `riderPay = fee − platform`; food is always reimbursement, never platform revenue; share and rules snapshot with the quote so later settings edits cannot change an existing order.

**Database operations (Priority 1)**
- Versioned, append-only migrations applied automatically on startup before any seed or request; `schema_migrations` audit table; per-migration `BEGIN IMMEDIATE` transaction including the history row; full rollback and clear error on failure; duplicate-execution prevention (history check re-verified inside the write lock); checksum/name/id/history-prefix validation on every start; preflight guard for legacy duplicate active deliveries; tested upgrade from legacy, already-indexed and fresh databases.
- Online backup command (`VACUUM INTO`, tested with WAL data), verification, restore and migration-failure procedures documented in `docs/BACKUP-AND-RECOVERY.md`.

### 5.2 Partially completed

| Area | What exists | What is missing |
|---|---|---|
| Food matching | Client-side token prefix match, quantities, coverage ranking, misses | Server-side matching API, local-language aliases, canonical products, fuzzy/trigram suggestions, variants/sizes/options/modifiers, stock counts, preparation windows, allergen/dietary constraints |
| Unified list | `sessionStorage` cart surviving refresh in the same tab | Server-persisted lists/carts per account, merge on sign-in, cross-device sync |
| Delivery location | Pin on map, GPS, manual coordinates, reuse of last completed order's address | Saved address book (list/add/edit/delete), geocoding/address lookup, dispatcher pin review and reason log |
| Service zones | 17 imported polygons (18 names), Cuevas choice, one custom polygon per tariff | Default coverage for 10 tariffs (Isdaon, Algon, Algon JJM, Onoman, Maitum, Sarmiento, Simulao, Babadan, Timberland, Lower / Upper Lucad), multiple polygons per area, separate remote sub-area shapes, verified boundaries |
| Rider purchase | Unit prices, lower/equal immediate purchase, higher-price approval, receipt reference | Receipt image/evidence, itemised bill reconciliation, substitutions/missing lines/quantity changes, explicit purchase record separate from order snapshot, failed-delivery/custody flow, rider availability and cash limit |
| Rider finances | Derived from own order snapshots (earnings, advances in transit, food recovered) | Server-side advance ledger, remittance/reconciliation, payout batches, corrections/reversals, earnings API |
| Order lifecycle | 7 states, 7-second polling | Kitchen/merchant acceptance and rejection, timers and auto-expiry, dispatch assignment/reassignment, ETA, cancellation after acceptance, cancellation reasons |
| Receipts | Itemised `.txt` download; original food total retained | Printable/HTML receipt, original *unit* prices in receipt (only `originalFood` total is kept on the order; prior snapshots exist only in `events`), purchase approval history visible to customer |
| Price/quote governance | Quote-time settings snapshot, event log | Server-side optimistic concurrency/version checks on settings, menu and zones (UI check is advisory), effective-dated rate revisions, publish/rollback workflow, audit-log viewer |
| Admin revenue | Completed-only metrics and CSV computed in the browser from `state.orders` | Server-side date filtering/aggregation/pagination, dedicated transaction history, remittance and payout reconciliation |
| Admin management | Rider create + list; menu CRUD; fee/zone editors | Customer management (view/suspend), rider suspend/edit/revoke sessions, "restaurant" management (see 5.3) |
| Security | See section 7 | Proxy/TLS awareness, security headers, MFA, recovery, suspension, session management, cleanup |

### 5.3 Missing (blueprint scope not yet built)

- **Roles:** restaurant owner, kitchen staff, dispatcher/support, finance. Only `customer`, `rider`, `admin` exist.
- **Merchant/branch model:** no `merchants`, `branches`, pickup locations, opening windows, heartbeats, capacity, pause, minimum basket or merchant membership. "Restaurant management" in the current app is only editing the `shop` string and items on menu products.
- **Catalogue:** no canonical products/aliases, variants, option groups/modifiers, inventory/reservations, menu revisions or atomic menu imports.
- **Groups outside the pilot:** online payment gateway/hosted checkout/webhooks/refunds; multi-pickup customer flow (the Separate Store charge is priced in the engine but not reachable in the UI); promotions; reviews/ratings; issue reporting/cases; reorder.
- **Notifications:** no push, SMS or email; no outbox/worker; status is polled every 7 seconds.
- **Location tracking:** no foreground rider GPS samples or customer map tracking; only the confirmed delivery pin exists.
- **Finance:** no journal, commission terms, cash remittances, payout batches, refunds/reversals.
- **Platform:** no health endpoint, no structured logging/alerting, no automated/scheduled backups, no PostgreSQL/PostGIS path, no audit log UI.
- **Identity:** no password recovery, email/phone verification, MFA, account suspension, active-session listing.

---

## 6. Business logic and transaction accuracy

### Controls confirmed working

- Prices, fees, totals, shares and statuses are computed on the server; client-supplied money fields are ignored/stripped.
- Quote lock is exactly 300 seconds from issue; a valid quote survives cutoffs and admin edits; an expired quote requires a new one; a repeated submission of a used quote returns the original order (even after cancellation/expiry).
- One active COD order per customer is enforced by the SQLite partial unique index and the transaction; losing carts are untouched.
- Checkout re-validates menu availability, item identity/price/shop and zone membership inside the transaction.
- Menu/shop mixing is rejected; duplicate item rows are rejected; a stale or unavailable item blocks checkout.
- Higher unit price on any line requires customer approval even if the overall food subtotal falls; each proposal has a fresh ID and stale approvals/rejections return `409`.
- Rider purchase, arrival, adjustment and delivery actions require the assigned rider; customer decisions require the order owner; admin actions require the admin role.
- Waiting fee requires strictly more than 30 minutes after the rider's recorded arrival, a rider request and an admin confirmation; a repeated request adds nothing.
- Big Volume is explicit, once per order, and requires admin or assigned rider; a later admin setting change cannot remove eligibility that was locked at quote time.
- `platform` is always a share of delivery charges only (rounded per order); food is reimbursement; completed-only revenue; cancelled/active orders contribute zero.
- Cash tendered must be at least the current total; change = cash − total; completing twice is rejected; cancelling after purchase is rejected for admin.
- All order writes run in `BEGIN IMMEDIATE` SQLite transactions, and every action appends an audit event.

### Delivered in earlier increments

- **One active delivery per rider.** Previously a rider could claim any number of open orders. Now `POST /api/orders/:id/claim` returns `409` (`Finish your current delivery before claiming another order.`) while the rider holds an order that is not `completed` or `cancelled`, and the `one_active_trip` partial unique index makes the rule hold at the database level. Cancelling a claimed order (admin) or completing it releases the slot. Covered by the test “a rider can hold only one active delivery at a time”, including persistence across restart, a second rider claiming in parallel, release by cancellation, and release by completion. README updated.

### Delivered in Priority 1 (versioned migrations)

- Replaced the inline schema block in `server/db.js` with `runMigrations` from `server/migrations.js`; the transaction helper moved to `server/sqlite.js` and is re-exported from `db.js` so existing imports are unchanged.
- Migration 1 (`baseline pilot schema`) creates all pilot tables and `one_active_cod` with `IF NOT EXISTS`, so fresh and legacy databases both adopt it. Migration 2 (`one active trip per rider`) adds `one_active_trip` after a preflight that refuses to upgrade while any rider holds two unfinished orders.
- `schema_migrations` tracks execution with SHA-256 checksums. Edited applied migrations, unknown ids, non-contiguous history and invalid definitions are rejected before any change. Failed migrations roll back every statement and are not recorded; retrying after a fix works. Tested against legacy, current-schema and fresh databases, plus a live upgrade of both project databases.

### Delivered in Milestone 1 (personal shopping request)

- Added migration 3 (`personal shopping requests`) creating `requests` with generated `customerId`/`riderId`/`status`/`reference` columns and indexes `unique_request_reference`, `one_active_request`, `one_active_request_trip`, `requests_status`. Migrations 1–2 were not edited; migration tests now expect three applied migrations and check the new table/indexes.
- Added `shared/requests.js` (`parseRequestText`, limits) and `server/requests.js` (`referenceFor`, `uniqueReference`, `createRequest`). Request snapshots keep `request` (original text, structured items, instructions) separate from `purchase` (null) and `approvals` (empty); `food` and `total` stay `null` until the rider's actual purchase; `fee`, `share`, `platform`, `riderPay` are locked from the delivery quote's settings snapshot.
- Added `POST /api/request-quotes`, `POST /api/requests` and `POST /api/requests/:id/:action` (`cancel` only), role/ownership checks, five-minute expiry, zone revalidation, quote retry idempotency and `request.create`/`request.cancel` events. `GET /api/state` now includes `requests` filtered per role with rider redaction for open requests.
- Replaced `src/Storefront.jsx` with the personal shopping request homepage and My requests dialog; updated `src/main.jsx` (My requests replaces cart); removed `src/Orders.jsx`; added request styles; updated `qa/browser.mjs` and `qa/customer.mjs` for the new flow. `qa/ops.mjs`, `qa/accounts.mjs`, legacy APIs and staff dashboards still pass unchanged.
- Verification details and commit hashes are in `docs/handoffs/OPENCODE-HANDOFF.md` and section 2 above.

### Known issues / residual risks (not yet fixed)

1. **Abandoned wait request.** If a rider completes delivery while a wait request is still pending, the admin can no longer confirm it (order is `completed`) and the fee is silently lost. The rider UI warns, but the server does not require resolution. Decide policy (resolve before handoff vs. void and record).
2. **No server-side concurrency check for admin configuration.** Two admins saving settings/menu/zones simultaneously can overwrite each other; the “changed on another device” check exists only in the browser before saving. (Audit events still record both writes.)
3. **Legacy duplicate trips block migration 2 by design.** A pre-existing database with a rider holding two unfinished orders refuses to start with a clear error naming the rider and order ids; migration 2 rolls back and nothing is guessed. Operator resolves the duplicates then restarts (documented in `docs/BACKUP-AND-RECOVERY.md` §4). Current project databases are clean.
4. **Collinear boundary points rejected.** `simpleRing` rejects consecutive collinear corners, so a boundary drawn with a point on a straight edge needs that point undone. Concave simple polygons are accepted.
5. **Scope of admin adjustments.** Admin can add Big Volume to an `open` order before any rider has claimed it (server allows it; UI offers it on every active order). Confirm this is intended.
6. **Order rows are not paginated.** `/api/state` returns full history for admin/rider every 7 seconds; fine for a pilot, not for volume.
7. **Housekeeping.** Expired sessions and quotes are never pruned and `events` grows without bound; snapshots include customer PII.
8. **Minor frontend issues.** Cart count can be stale if an admin removes an item while it is in the bag; no SPA fallback route (the app is single-page, so only deep links are affected); unaudited browser accessibility details (focus return after modal close, announcements for total changes).
9. **`waitRequested` remains true** in the order snapshot if the order is completed before confirmation (cosmetic).
10. **`/api/locate` has no request schema** (malformed input fails closed to `{areas: [], estimate: null}`).
11. **Rider UI still shows “Claim order” on available orders while a delivery is active**; the server rejects it with the new clear message. Hiding/disabling the button is a small UX follow-up.

---

## 7. Security concerns

**Good foundations (verified in code/tests):**
- Argon2id (19 MiB, t=2, p=1) with random per-user salts; timing-safe comparison; unknown emails still run a hash; no default or hard-coded passwords — random staff passwords are written once to `data/accounts.txt` with exclusive-create flag and never served.
- Session tokens are 256-bit random, stored server-side, delivered as HttpOnly `SameSite=Strict` cookies; new token on login; logout deletes the session and clears the cookie; expired sessions rejected.
- Registration cannot set a role; only admins can create riders; all privileged routes re-check the role and object ownership on the server.
- Zod schemas validate and strip bodies; money/amounts are integer-validated; settings validated before persistence; origin check on non-GET requests when `Origin` is present; rate limit on register/login/staff creation.
- React escaping; CSV export deliberately excludes free text and only emits UUIDs, dates and numbers (no spreadsheet formula injection); `Cache-Control: no-store` on `/api/*`; database and credentials excluded from Git.

**Gaps to address before real customer data:**
1. **Reverse-proxy awareness is not configured.** Fastify `trustProxy` is off, so behind a TLS-terminating proxy `req.protocol` is `http`: cookies will not get `Secure`, and the Origin check (`req.protocol + '://' + req.host`) will reject legitimate HTTPS writes. Needs explicit, tested proxy configuration (allow-listed hops) and `Secure` cookies.
2. **No security headers:** no CSP, `X-Content-Type-Options`, `Referrer-Policy`, frame-ancestors, or HSTS at the proxy.
3. **Privileged account protections:** no MFA for admin, no login lockout beyond 20/min/IP, no password recovery or password change, no email/phone verification.
4. **No suspension/revocation:** compromised or offboarded customers/riders cannot be disabled; no active-session list or “log out everywhere”.
5. **Session lifetime:** fixed 24 h, not rotated or extended; no idle timeout.
6. **CSRF posture:** `SameSite=Strict` plus Origin-when-present is reasonable, but requests with no `Origin` header are accepted; consider requiring a custom header or CSRF token for mutations if non-browser clients are not intended.
7. **Rate limiting is in-memory and partial:** only auth/staff/register are limited; `/api/locate`, `/api/state`, quotes and order actions are unlimited; behind a proxy the IP key becomes the proxy address unless `trustProxy` is set; a shared store is needed for multiple instances.
8. **Filesystem trust:** SQLite and `accounts.txt` rely on OS permissions (`0o600` is not enforced the same way on Windows); no encryption at rest; rotate the seeded credentials and delete the plaintext file after storing them in a password manager.
9. **Personal data / audit:** `events` stores full snapshots (names, phones, addresses, pins) with no retention or deletion workflow; no privacy notice; this pilot collects delivery pins and phone numbers, so Data Privacy Act review, retention limits and access controls are required before live use.
10. **Map/GPS privacy:** tiles load from `tile.openstreetmap.org` (reveals users' IPs/areas; OSM tile policy forbids relying on it at scale); the pin is sent to the local API; directions open Google Maps; no raw GPS trail exists yet (good), but define retention before adding tracking.
11. **Future uploads:** receipt photos and menu imports must be validated, re-encoded, stored privately and served through short-lived authorised links.

---

## 8. Database issues

- **Migration system (resolved in Priority 1).** Schema changes go through `server/migrations.js` and are tracked in `schema_migrations` (see section 3). Future schema changes must append a numbered migration; never edit or delete a shipped migration.
- **Snapshot-only model.** Orders, requests, quotes and events are JSON blobs. It is simple and preserves history well, but there are no foreign-key/CHECK constraints (`PRAGMA foreign_keys` is not enabled), no relational line items or ledger, and every report scans and parses JSON in application code. Request snapshots reserve `purchase` and `approvals` for later milestones; `request.request` must stay immutable once the purchase flow is added.
- **No snapshot version field** on stored order/quote JSON; readers currently tolerate missing properties. Add a schema version when the order shape next changes materially.
- **Unbounded growth:** `events`, `sessions`, `quotes` are never pruned; `events` duplicates full snapshots (including PII).
- **Single-writer SQLite** is appropriate for one local host; WAL + 5 s busy timeout are set. Not suitable for multiple app instances; the blueprint's target is managed PostgreSQL + PostGIS with migrations and background jobs.
- **Backups:** manual only. The verified online `VACUUM INTO` backup, verification and restore procedures are in `docs/BACKUP-AND-RECOVERY.md`; scheduling, off-host encrypted storage and regular restore rehearsals are still operator responsibilities.
- **Indexes:** beyond primary keys and the two partial unique indexes, there are no indexes on status/date/rider/customer columns used by listing queries.

---

## 9. UI/UX improvements

- **Rider:** disable “Claim order” while an active delivery exists and explain why; show a compact active-delivery banner; make pending-wait resolution explicit before handoff; allow multiple receipt references/notes.
- **Customer:** printable/HTML receipt and reorder; show original quoted price next to actual price per line; saved addresses list; status timeline with timestamps and rider contact only after claim; food item variants/sizes when the catalogue supports them; offline/reconnect indicator and “last updated” time instead of silent polling.
- **Admin:** server-side date filters and pagination for orders/revenue; audit log viewer; customer and rider directory with account status; confirmation dialogs with reasons (not bare `window.confirm`); dirty-state tracking and reset in fee/menu forms; show default polygon coverage versus custom boundaries.
- **Map:** vertex editing (drag/remove points) for custom zones, not only undo/clear; clearer overlap warnings; show which tariffs lack default coverage.
- **Accessibility:** keyboard-only pass, focus trapping/restoration in `<dialog>`, `aria-live` announcements for cart/quote total changes, contrast audit, reduced-motion support, descriptive table/list semantics; test at 200% zoom.
- **Localisation:** interface is English only; matching should eventually understand Filipino/Bisaya item words and common aliases.
- **Design consistency:** global styles are sound and responsive at the tested widths (360–1440 px); keep the shared `.panel`/`.row`/`.stack` primitives and `.ops` namespace when extending.

---

## 10. Production deployment requirements

1. **Hosting & TLS:** Node 24.7+ (required by `node:sqlite` and `crypto.argon2`), process manager or container, loopback-only Node behind a TLS reverse proxy; set/verify `trustProxy`, secure cookies, origin policy, HSTS and security headers. No public deployment exists today.
2. **Secrets & accounts:** rotate seeded admin/rider passwords, store them in a password manager, delete plaintext `data/accounts.txt`, use distinct databases/credentials per environment, keep `.env` files out of source control, never expose secrets to Vite.
3. **Database:** choose SQLite-with-disciplined-backups for a single-host pilot or migrate to managed PostgreSQL/PostGIS for scale. Versioned migrations are in place (`server/migrations.js`); still needed: scheduled encrypted off-host backups, point-in-time recovery or managed snapshots, periodic restore rehearsals (see `docs/BACKUP-AND-RECOVERY.md`), and isolating the DB file from the web root.
4. **Business decisions before live orders:** agree platform share (currently 0%), allocation of the six extras (rain, wait, volume, remote, etc.), rider pay, failed-delivery loss and dispute policy, rider cash limits, and cancellation rules. The system currently records; it does not adjudicate.
5. **Data and zones:** replace sample menu/photos; verify all 28 tariff boundaries and aliases with dispatch; map the 10 uncovered areas and confirm Cuevas split and presumed correspondences (e.g., Pulang-lupa → Red Soil, Langkila-an → Langkilaan, town centres → Poblacion); confirm remote-area flags; decide operating windows/closure policy.
6. **Payments:** COD only. Enabling online payment requires a hosted gateway (e.g., PayMongo/Maya evaluation), server-side webhook verification, refunds/reconciliation, and legal review of the ₱10 online charge.
7. **Maps:** comply with OSM tile policy (or contract a tile provider) before public traffic; consider Google Maps/MapLibre + OSRM per blueprint for geocoding/routing.
8. **Privacy & legal:** DPA-compliant privacy notice, consent, retention/deletion schedules, access controls, processor agreements, merchant/rider terms, food-handling permits, receipts/tax obligations, fee disclosures.
9. **Observability & ops:** health endpoint, structured logs with PII redaction, alerting (unassigned orders, failed writes, duplicate postings), uptime checks, incident runbook, and staff training.
10. **Quality gates:** CI running `npm test`, `npm run build` and the Playwright QA scripts; keep the QA database separate from the live database; pin Node version; document a release/rollback procedure (Git tags + migration notes).

---

## 11. Discrepancies between the Codex summary and the code

| Codex summary claim | Actual state |
|---|---|
| Administrator “Customer management” | Not implemented — no customer list, search, edit or suspend |
| Administrator “Rider management” | Create rider + list riders only; no suspend, edit, delete or session revocation |
| Administrator “Restaurant management” | No restaurant/merchant record; admins edit menu items whose `shop` is a free-text field |
| “Receipt recording” | Merchant receipt reference text only; no image upload or verification |
| “Receipt generation” | Downloadable plain-text receipt for completed customer orders; no print/HTML view |
| “Reuse of previous delivery addresses” | Reuse of the last completed order's address only; no saved address book |
| “Transaction records” | Admin sees order history with itemised breakdowns; no separate financial ledger/transactions API |
| “17 automated tests passing” | Confirmed before takeover; 18 after the rider-trip fix; 25 after the migration framework |

Everything else in the Codex summary (customer flow, rider flow, pricing engine, 28 areas, day/night, five-minute lock, six charges, backend validation) matches the code and passed verification.

---

## 12. Revised roadmap — personal shopping platform

The business owner changed the priority: personal shopping and rider purchasing is now the primary requirement. The old catalog-oriented roadmap (including Priority 2 admin config concurrency checks, better catalogue/matching, merchant/kitchen roles) is superseded. Full architecture, data-model notes, proposed future migrations and open owner decisions are in **[docs/PERSONAL-SHOPPING.md](PERSONAL-SHOPPING.md)**.

| Milestone | Increment | Status / next acceptance criteria |
|---|---|---|
| 0 | ✅ Baseline, one active trip per rider, versioned migrations | Done (`5076255`, `ab07243`, `a8afc28`) |
| **1** | ✅ **Customer shopping request** (homepage redesign + structured request records + preserved original instructions) | **Done in this increment** — migration 3, `POST /api/request-quotes`, `POST /api/requests`, cancel action, new homepage and My requests UI, 5 new tests, QA updated, roadmap and handoff refreshed |
| **2** | ▶ **Rider assignment and request acceptance** — next | Rider dashboard for requests; rider sees reference, items, instructions, destination, est. delivery fee, date/time; accept/reject; contact/pin visible only after assignment; one active delivery per rider via `one_active_request_trip`; events; UI + tests + QA |
| **3** | **Private, order-specific messaging** | Migration 4 for messages/attachments; customer, assigned rider and authorised admin only; text + validated private image uploads; polling notifications; tests |
| **4** | **Customer approval for unavailable items, substitutions and price changes** | Rider asks before substitutions or material price changes; proposal IDs; explicit approval required before purchase where applicable; audit + UI + tests |
| **5** | **Actual purchase recording and receipt image uploads** | Rider records actual items, quantities, unit prices, line totals, food subtotal, unavailable items, approved substitutions, receipt reference + photo and optional item photos; separate from original request; private storage; tests |
| **6** | **Customer verification of actual purchased items** | Itemised actual purchase summary; customer can contact rider, report an issue and verify the purchase; audit + UI + tests |
| **7** | **Final cash collection, change and reconciliation** | Final total = actual food + delivery fee + extras; cash received/change; completion; separate food reimbursement, delivery fee, extras, platform share, rider payout, cash; completed-only revenue includes requests; tests |
| **8** | **Admin dashboard for request and purchasing workflow** | Requests queue/monitoring, full evidence, messaging oversight, disputes, customer/rider management, financial summary/export; retire or separate legacy menu/order screens; UI + tests + QA |
| **9** | **Comprehensive audit trails for financial and order-status changes** | Standard event taxonomy for requests, approvals, purchases, evidence, messages, cash/change, adjustments and cancellations; append-only; authorised timeline view; retention/redaction; tests |

Out of pilot scope for now: restaurant catalog/menu ordering UI, conventional cart checkout, online payment gateway, native rider app, reviews/coupons/loyalty.

---

## 13. Working agreements for continued development

- Run `npm test` and `npm run build` after every change; run `node qa/ops.mjs` after any behaviour change; restart `node qa/serve.mjs` before `qa/browser.mjs`, `qa/accounts.mjs`, `qa/customer.mjs` when backend code changes.
- Keep every monetary value in integer centavos, all business time in `Asia/Manila`, and all pricing/role checks on the server.
- Schema changes go through `server/migrations.js` only: append a new numbered migration, never edit/reorder/delete a shipped one, add upgrade tests, and document the change. Take a backup before upgrading a real database (`docs/BACKUP-AND-RECOVERY.md`).
- Never commit `data/`, `.superpowers/`, `backups/`, `.env*` or `dist/`; update this document, `README.md` and `docs/handoffs/OPENCODE-HANDOFF.md` whenever a rule, schema object or limitation changes.
- The QA scripts intentionally create test buyers and orders only in their own databases; keep the live `data/pasa-buy.sqlite` free of test data.
- Personal shopping rules: the customer pins the store, but never show a menu, catalog, cart or prices; preserve `request.text` verbatim and keep `request.request` immutable; `food` and `total` come only from the rider's recorded actual purchase; never allow unapproved substitutions; keep food reimbursement separate from platform revenue; keep every order conversation private to its participants and authorised admins.
- New customer features go on the `requests` workflow, not the legacy catalog/cart/order endpoints. Legacy endpoints and staff screens stay only until milestones 2–8 replace them, and must keep their existing tests passing until then.
- There is no public deployment; do not treat the pilot as production-ready until the requirements in section 10 are met.
