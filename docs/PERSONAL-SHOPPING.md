# PASA-BUY — Personal shopping architecture and revised roadmap

**Date:** 20 December 2026  
**Status:** Business-model correction accepted. Milestone 1 is implemented; milestones 2–9 remain.

---

## 1. Business model

PASA-BUY is a **personal food-buying and delivery service**, not a restaurant marketplace.

1. The customer describes what they want. They do not choose a restaurant, browse a catalog, use a cart, or know menu prices.
2. The rider accepts the request, communicates with the customer in a private order conversation, buys the items with personal funds, records the actual purchase and receipt evidence, and delivers.
3. The customer approves substitutions and material price changes before purchase.
4. On delivery the customer pays the rider the **actual purchased food amount** plus the fixed delivery fee and applicable additional charges.
5. The original request and the actual purchase record stay separate. Food is reimbursement to the rider, never platform revenue.

The delivery pricing model is unchanged: 28 fixed service areas, day/night Asia/Manila bands (06:00 / 18:00 defaults), a 300-second quote lock, and the six configurable additional charges.

---

## 2. Architecture decision (Milestone 1)

The new model uses a dedicated `requests` table added by **migration 3** (`personal shopping requests`). The legacy `orders` model, its endpoints and its rider/admin screens remain in place temporarily for historical pilot data and existing tests. The customer storefront no longer exposes the catalog, cart or menu checkout.

### 2.1 Tables

Existing tables are unchanged: `users`, `sessions`, `config`, `quotes`, `orders`, `events`, `schema_migrations`.

New table (migration 3):

```sql
CREATE TABLE requests(
  id TEXT PRIMARY KEY,
  quoteId TEXT UNIQUE NOT NULL REFERENCES quotes(id),
  snapshot TEXT NOT NULL,
  customerId TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.customerId')),
  riderId    TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.riderId')),
  status     TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.status')),
  reference  TEXT GENERATED ALWAYS AS (json_extract(snapshot, '$.reference'))
);
```

Indexes:

- `unique_request_reference` — unique on `requests(reference)`.
- `one_active_request` — unique partial index on `requests(customerId)` where status is not `completed` or `cancelled`.
- `one_active_request_trip` — unique partial index on `requests(riderId)` where `riderId IS NOT NULL` and status is not `completed` or `cancelled` (ready for rider assignment).
- `requests_status` — index on `requests(status)`.

### 2.2 Request snapshot

The snapshot is the source of truth, matching the existing snapshot-oriented style:

```json
{
  "id": "uuid",
  "kind": "shopping",
  "reference": "PB-20261220-ZH32",
  "quoteId": "uuid",
  "createdAt": 1766130600000,
  "status": "open",
  "completedAt": null,
  "cancelledAt": null,
  "customerId": "uuid",
  "customerName": "Customer name",
  "phone": "09123456789",
  "pin": { "lat": 8.0445, "lng": 126.063 },
  "area": "Trento",
  "address": "House number, street, barangay",
  "notes": "Gate color or delivery instructions",
  "band": "Day",
  "base": 4500,
  "extras": [],
  "fee": 4500,
  "share": 0,
  "platform": 0,
  "riderPay": 4500,
  "food": null,
  "total": null,
  "request": {
    "text": "Verbatim customer input, including line breaks.",
    "items": [
      {
        "name": "Chicken Burgers",
        "qty": 2,
        "store": "Preferred store or empty string",
        "brand": "",
        "size": "",
        "flavor": "",
        "instructions": "",
        "alternatives": ""
      }
    ],
    "instructions": "General instructions for the rider"
  },
  "riderId": null,
  "riderName": null,
  "claimedAt": null,
  "purchase": null,
  "approvals": []
}
```

Rules already enforced:

- `request.text` is stored exactly as submitted (only a length limit and non-blank check). Parsing never rewrites it.
- `request.items` is the structured list: name, quantity, optional store, brand, size, flavor, per-item instructions and acceptable alternatives.
- `food` and `total` stay `null` at request time. They can come only from the rider's recorded actual purchase.
- `purchase` is reserved for the separate actual purchase record; `approvals` is reserved for explicit customer decisions.
- `fee`, `share`, `platform` and `riderPay` are locked from the delivery quote's settings snapshot. `platform = round(fee × share / 100)`; `riderPay = fee − platform`.
- Unknown fields such as client-supplied prices, fees or totals are stripped by the Zod schemas.

### 2.3 Delivery quote flow

- `POST /api/request-quotes` (customer only) accepts `pin`, `area`, `phone`, `address`, `notes`. It resolves the pin against the existing service areas and calls the existing `quote({ area, food: 0 }, settings, now)`. The result is stored in `quotes` with `kind: 'request-quote'`, the settings snapshot and `expiresAt = now + 300000`.
- `POST /api/requests` (customer only) consumes a valid request quote within five minutes, inside `BEGIN IMMEDIATE`:
  - re-checks ownership, quote kind, 300-second expiry and the delivery zone;
  - uses structured `items` from the request body, or parses `requestText` with the shared parser when items are omitted;
  - rejects the request if the customer already has an active request (`one_active_request`);
  - stores the request and appends an `events` row with action `request.create`.
- `POST /api/requests/:id/:action` supports `cancel` for the owner or an admin while status is `open`; it sets `cancelledAt`, records who cancelled, releases the active slot and appends `request.cancel`.
- Re-submitting the same quote returns the existing request (idempotent), including after cancellation.

### 2.4 Visibility

- `GET /api/state` now includes `requests`.
  - Customer: own requests only.
  - Admin: all requests.
  - Rider: open requests and requests assigned to that rider; for open requests, `pin`, `address`, `phone`, `notes`, `customerName` and `customerId` are removed until assignment (same rule as legacy open orders).
  - Guest: empty list.
- Rider and admin screens for requests arrive in the next milestones. Existing rider/admin dashboards still show legacy `orders` until then.

### 2.5 Frontend changes

- `src/Storefront.jsx` is now the personal shopping homepage:
  - heading **“What would you like us to buy for you?”**;
  - free-form request textarea, auto-parsed into editable structured item rows;
  - per-item optional fields: preferred store/restaurant, brand, size, flavor, special instructions, acceptable alternative;
  - general instructions and contact number;
  - existing Leaflet map, GPS, manual coordinates, address/notes and fixed-area estimate through `src/Map.jsx`;
  - **Send Shopping Request** action: fetches a request quote and submits the request; guests are asked to sign in, and missing locations open the map first;
  - **My requests** list with reference, status, original text, structured items, delivery fee and cancel action while `open`.
- `src/main.jsx` replaces the cart button with **My requests**; the catalog, product cards, cart and checkout modals are removed from the customer UI.
- `src/Orders.jsx` (old menu checkout and history) was deleted. `src/match.js` remains unused for now with its existing unit test; the admin Menu tab and legacy `/api/quotes`, `/api/orders`, `/api/revenue` endpoints stay for legacy data and existing tests until milestones 8–9 retire them.

### 2.6 Reference format

`PB-YYYYMMDD-XXXX`, using the Asia/Manila calendar date and four random characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (no ambiguous I/O/0/1). Uniqueness is enforced both by retry lookup and a unique index.

---

## 3. Revised development roadmap

Each milestone is one logical increment with automated tests, a GitHub-style local Git commit, updated documentation and a refreshed `docs/handoffs/OPENCODE-HANDOFF.md`.

| Milestone | User milestone | Scope | Key acceptance criteria | Status |
|---|---|---|---|---|
| **1** | 1 + 2 | **Customer shopping request** — homepage redesign, structured request records, preserved original instructions, delivery quote, request history, cancellation | Free-form request + structured rows; verbatim `request.text`; fixed area/day-night fee locked for 300 s; no menu dependency; guest/staff blocked; one active request per customer; `request.create`/`request.cancel` audit events; UI has no catalog/cart/checkout; tests + QA | ✅ **Done in this increment** |
| **2** | 3 | **Rider assignment and request acceptance** — new rider request dashboard, accept/reject, one active delivery per rider, assignment lifecycle | Riders see reference, items, instructions, destination, est. delivery fee, date/time; contact/pin redacted until acceptance; accept/reject transitions and role checks; `one_active_request_trip` enforced; events; UI + tests + QA | ▶ Next |
| **3** | 4 | **Private, order-specific messaging** — text and image messages between customer and assigned rider, admin oversight | New migration for messages/attachments; only customer, assigned rider and authorised admin can read/write; private image validation and storage; notifications via polling first; tests | Planned |
| **4** | 5 | **Customer approval for unavailable items, substitutions and price changes** | Rider asks before substitutions or material price changes; proposal IDs prevent stale decisions; no purchase without explicit approval where required; unavailable items handled explicitly; audit + UI + tests | Planned |
| **5** | 6 | **Actual purchase recording and receipt image uploads** | Rider records actual item name, quantity, unit price, line total, food subtotal, unavailable requested items, approved substitutions, receipt reference + receipt photo, optional item photos; original request remains unchanged; `purchase` separate from `request`; tests | Planned |
| **6** | 7 | **Customer verification of actual purchased items** | Customer sees itemised actual purchase breakdown, can contact the rider or report an issue, and verifies/reviews the purchase; status and audit trail updated; tests | Planned |
| **7** | 8 | **Final cash collection, change and reconciliation** | Final total = actual food + delivery fee + applicable extras; cash received and change; completion; food reimbursement, delivery fee, extras, platform share, rider payout and cash kept separate; completed-only revenue includes requests; tests | Planned |
| **8** | 9 | **Admin dashboard for the shopping request and purchasing workflow** | Requests queue/monitoring, full request/purchase/approval evidence, messaging oversight, disputes, customer/rider management, financial summary/export; retire legacy menu/order screens or clearly separate historical orders; UI + tests + QA | Planned |
| **9** | 10 | **Comprehensive audit trails for all financial and order-status changes** | Standard event taxonomy for request status, approvals, purchase, messages/images, cash, change, adjustments and cancellations; append-only; authorised timeline view; retention/redaction plan; tests | Planned |

### 3.1 Proposed later migrations (confirm during each milestone design)

- **Migration 4:** private messaging and attachment metadata (`request_messages`, `request_attachments`) with indexes; files stored privately outside `public/`, served through authorised endpoints.
- **Migration 5:** approval and purchase evidence structure if not kept purely in the request snapshot (`request_approvals`, `request_purchases`, `purchase_lines`), plus receipt/item image metadata.
- **Migration 6:** audit lookup support (for example indexed request/event mapping or additional append-only audit columns) if the existing `events` table needs faster request timelines.

Migrations 1–3 must never be edited or reordered. All new schema changes must be appended.

### 3.2 Cross-cutting rules for every milestone

- Keep all monetary values in integer centavos and all business time in `Asia/Manila`.
- Keep delivery pricing area-based with the 28 fixed tariffs, 300-second quote validity and existing six charges.
- Never require a restaurant selection or menu prices from the customer.
- Never let `request.request` be overwritten by purchased items.
- Never substitute silently.
- Never classify food reimbursement as platform revenue.
- Role checks, ownership checks and money calculations stay on the server.
- Test with isolated temporary/QA databases; never write test data into `data/pasa-buy.sqlite`.
- Update the handoff and docs after each increment; stop and report before the next milestone.

---

## 4. Open decisions for the business owner

Do not invent rules for these. Record them as open questions until the owner decides:

1. Platform share remains **0%** by default. Confirm the percentage and how the six additional charges (rain, separate store/shop, big volume, long waiting time, online payment above ₱1,000, remote/rough roads) are allocated between platform and rider.
2. Policy when a customer cannot pay on delivery or refuses the purchase after the rider already paid with personal funds.
3. Cancellation rules after rider assignment and after purchase.
4. Whether same-price or lower-price purchases still require customer approval, or only substitutions and material increases.
5. Exact definition of "material price change" and any approval timeout.
6. Maximum items/text length per request and whether the original request may ever be amended (current decision: immutable; customer can cancel only while `open`).
7. Image size/count limits, allowed formats, retention period and deletion policy for chat/receipt/item photos.
8. Rider cash limits and handling of multiple stores per request (for the Separate Store/Shop charge).
9. Whether one active request per customer stays the rule for the new model.
10. Retention and privacy policy for request snapshots, chat messages and audit events (Data Privacy Act review).
11. Online payment is still out of scope; do not enable the online-payment charge without a hosted gateway decision.
