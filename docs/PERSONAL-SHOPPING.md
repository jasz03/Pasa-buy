# PASA-BUY — Personal shopping architecture and revised roadmap

**Date:** 20 December 2026  
**Status:** Milestones 1–5 and 7 are implemented. 6, 8 and 9 are partly implemented; see section 3. Updated 22 December 2026.

---

## 1. Business model

PASA-BUY is a **personal food-buying and delivery service**, not a restaurant marketplace.

1. The customer describes what they want. They pin the actual store to buy from and the delivery location. They never browse a menu or catalog, use a cart, or need to know prices. After accepting, the rider may send photos of the store's menu for that booking, and the customer may change a copy of the list until the food is bought.
2. The rider accepts the request, communicates with the customer in a private order conversation, buys the items with personal funds, records the actual purchase and receipt evidence, and delivers.
3. The customer approves substitutions and material price changes before purchase.
4. On delivery the customer pays the rider the **actual purchased food amount** plus the fixed delivery fee and applicable additional charges.
5. The original request and the actual purchase record stay separate. Food is reimbursement to the rider, never platform revenue.

**Decided 22 December 2026, not built:** the delivery fee will be based on the road distance from the store to the customer. The rates are waiting for the owner: [DISTANCE-FEE-DECISIONS.md](DISTANCE-FEE-DECISIONS.md). Until then the delivery pricing model is unchanged: 28 fixed service areas, day/night Asia/Manila bands (06:00 / 18:00 defaults), a 300-second quote lock, and the six configurable additional charges.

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
  "share": 25,
  "platform": 1125,
  "riderPay": 3375,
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

- `POST /api/request-quotes` (customer only) requires `store` (`name`, `pin`, optional `address`), which is copied to the request and shown to riders, and accepts `pin`, `area`, `phone`, `address`, `notes`. It resolves the pin against the existing service areas and calls the existing `quote({ area, food: 0 }, settings, now)`. The result is stored in `quotes` with `kind: 'request-quote'`, the settings snapshot and `expiresAt = now + 300000`.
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
- Rider and admin screens for requests are in `src/OpsRequests.jsx` and `src/Remittance.jsx`; see section 2.7.

### 2.5 Frontend changes

- `src/Storefront.jsx` is now the personal shopping homepage:
  - heading **“What would you like us to buy for you?”**;
  - free-form request textarea that updates the item rows while typing (`mergeItems` in `shared/requests.js`) and keeps manual edits, optional details, added rows and removed rows;
  - store pin with name, both pins on one map, and address auto-fill that never replaces typed text (`server/geoapify.js`, needs `GEOAPIFY_KEY`);
  - live rider location during an active booking (`src/Tracking.jsx`);
  - per-item optional fields: preferred store/restaurant, brand, size, flavor, special instructions, acceptable alternative;
  - general instructions and contact number;
  - existing Leaflet map, GPS, manual coordinates, address/notes and fixed-area estimate through `src/Map.jsx`;
  - **Send Shopping Request** action: fetches a request quote and submits the request; guests are asked to sign in, and missing locations open the map first;
  - **My requests** list with reference, status, original text, structured items, delivery fee and cancel action while `open`.
- `src/main.jsx` replaces the cart button with **My requests**; the catalog, product cards, cart and checkout modals are removed from the customer UI.
- `src/Orders.jsx` (old menu checkout and history) was deleted. `src/match.js` remains unused for now with its existing unit test; the admin Menu tab and legacy `/api/quotes`, `/api/orders`, `/api/revenue` endpoints stay for legacy data and existing tests until milestones 8–9 retire them.

### 2.6 Reference format

`PB-YYYYMMDD-XXXX`, using the Asia/Manila calendar date and four random characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (no ambiguous I/O/0/1). Uniqueness is enforced both by retry lookup and a unique index.

### 2.7 Fulfilment flow

`open → claimed → approval → confirmed → purchased → completed`, plus `cancelled`. The state machine is `transitionRequest` in `server/requests.js`.

| Action | Who | From | Result |
|---|---|---|---|
| `accept` | rider | open | claimed; refused while the rider has any unfinished request or legacy order |
| `reject` | rider | open | stays open; hidden from that rider |
| `release` (reason) | assigned rider | claimed, approval | open again; hidden from that rider; fee returns to the quoted fee |
| `propose` | assigned rider | claimed, approval, confirmed | approval, with a new proposal ID |
| `approve` / `return` (reason) | customer | approval | confirmed / claimed |
| `purchase` | assigned rider | confirmed | purchased; no price may exceed the agreed price |
| `deliver` | assigned rider | purchased | completed; cash must cover the total |
| `cancel` | customer or admin | open | cancelled |
| `cancel` (reason) | admin only | claimed, approval, confirmed | cancelled |

Decisions made during implementation:

- `request.request` is never changed. The rider's list is `proposal`, the accepted one is `agreed`, and `purchase` holds what was paid. `approvals` keeps every customer decision with the list it was about.
- The price on the agreed list is a maximum. Paying less needs no new approval; paying more, substituting, omitting or adding an item does.
- Rejections and releases are kept in an append-only `rejections` list in the snapshot, visible to admins only.
- Separate Store/Shop and Big Volume charges are part of the list the customer approves, at the amounts locked with the quote. The Long Waiting Time charge is not available for requests yet.
- A replacement rider cannot read the chat of the rider before them.

Migration 4 adds `request_messages`, `request_receipts` (JPEG stored in the database, so backups include it), `remittances` and `remittance_items`.

Migration 5 sets the share to 25% in the live settings once. `POST /api/locate` adds `overlap: true` when boundaries conflict. If the locked quote differs from the fee on screen, the customer sees the new fee and must send again.

Endpoints: `GET/POST /api/requests/:id/messages`, `GET /api/requests/:id/receipt`, `GET /api/remittances` (admin: all, rider: own), `POST /api/remittances` (admin).

**Remittance:** due per booking = the platform share of the delivery fee, because food repays the rider and the rest is rider pay. Rider balance = total due − total received. Legacy orders are not included.

---

## 3. Revised development roadmap

Each milestone is one logical increment with automated tests, a GitHub-style local Git commit, updated documentation and a refreshed `docs/handoffs/OPENCODE-HANDOFF.md`.

| Milestone | User milestone | Scope | Key acceptance criteria | Status |
|---|---|---|---|---|
| **1** | 1 + 2 | **Customer shopping request** — homepage redesign, structured request records, preserved original instructions, delivery quote, request history, cancellation | Free-form request + structured rows; verbatim `request.text`; fixed area/day-night fee locked for 300 s; no menu dependency; guest/staff blocked; one active request per customer; `request.create`/`request.cancel` audit events; UI has no catalog/cart/checkout; tests + QA | ✅ **Done in this increment** |
| **2** | 3 | **Rider assignment and request acceptance** | Accept, reject, release, one active trip across requests and legacy orders, privacy before acceptance | ✅ Done |
| **3** | 4 | **Private, order-specific messaging** | Text chat for customer, assigned rider and admin. Image messages are not built | ✅ Text done |
| **4** | 5 | **Customer approval for unavailable items, substitutions and price changes** | Every list, substitution, omission or higher price needs explicit approval; proposal IDs block stale decisions | ✅ Done |
| **5** | 6 | **Actual purchase recording and receipt image uploads** | Prices paid, receipt number and private JPEG receipt photo. Separate item photos are not built | ✅ Done |
| **6** | 7 | **Customer verification of actual purchased items** | Customer sees the itemised purchase and receipt before paying and can chat. The customer can report a problem. No formal verify button | Partial |
| **7** | 8 | **Final cash collection, change and reconciliation** | Cash, change, completed-only revenue, per-booking remittance ledger with shortages | ✅ Done |
| **8** | 9 | **Admin dashboard** | Request monitoring, chat oversight, cancellation, remittance, revenue and CSV. Customer management, rider suspension and problem reports are built. Legacy retirement is not | Partial |
| **9** | 10 | **Comprehensive audit trails** | Every request action and remittance is written to `events`. Admins see a timeline. Personal details are removed after 90 days | Done |

### 3.1 Migration proposals from Milestone 1 (superseded by migration 4 in section 2.7)

- **Migration 4:** private messaging and attachment metadata (`request_messages`, `request_attachments`) with indexes; files stored privately outside `public/`, served through authorised endpoints.
- **Migration 5:** approval and purchase evidence structure if not kept purely in the request snapshot (`request_approvals`, `request_purchases`, `purchase_lines`), plus receipt/item image metadata.
- **Migration 6:** audit lookup support (for example indexed request/event mapping or additional append-only audit columns) if the existing `events` table needs faster request timelines.

Migrations 1–3 must never be edited or reordered. All new schema changes must be appended.

### 3.2 Cross-cutting rules for every milestone

- Keep all monetary values in integer centavos and all business time in `Asia/Manila`.
- Until the distance fee is built, keep the 28 fixed area tariffs, 300-second quote validity and existing six charges.
- The customer pins the store. Never show a menu, catalog, cart or prices, or require the customer to know prices.
- Never let `request.request` be overwritten by purchased items.
- Never substitute silently.
- Never classify food reimbursement as platform revenue.
- Role checks, ownership checks and money calculations stay on the server.
- Test with isolated temporary/QA databases; never write test data into `data/pasa-buy.sqlite`.
- Update the handoff and docs after each increment; stop and report before the next milestone.

---

## 4. Open decisions for the business owner

Do not invent rules for these. Record them as open questions until the owner decides:

1. **Decided 22 December 2026:** the platform share is 25% of the delivery fee including extra charges; riders keep 75%. It applies to new bookings only. Still open: pins outside coverage or close to an area edge ([DELIVERY-AREAS.md](DELIVERY-AREAS.md)).
2. **Decided 22 December 2026:** if a customer refuses, cannot pay or cannot be found after purchase, PASA-BUY repays the rider's food cost and gets the food. The delivery fee is not collected, so nobody earns it.
3. **Decided 22 December 2026:** after a rider accepts, the customer may ask to cancel until the food is bought. An admin approves or declines. There is no charge. Nobody can cancel after purchase.
4. Whether same-price or lower-price purchases still require customer approval, or only substitutions and material increases.
5. Exact definition of "material price change" and any approval timeout.
6. Maximum items/text length per request and whether the original request may ever be amended (current decision: immutable; customer can cancel only while `open`).
7. Image size/count limits, allowed formats, and item photos. **Decided 23 December 2026:** chat, receipt photos and customer details are removed 90 days after a booking ends.
8. **Decided 22 December 2026:** food is limited to ₱1,000 per booking, and a booking can move to another rider, who pays the first rider for bought food. Still open: handling of multiple stores per request (for the Separate Store/Shop charge).
9. Whether one active request per customer stays the rule for the new model.
10. **Decided 22 December 2026:** riders lose customer details and chat 24 hours after a booking ends, and a customer is blocked after 2 failed deliveries. Still open: retention and privacy policy for request snapshots, chat messages and audit events (Data Privacy Act review).
11. Online payment is still out of scope; do not enable the online-payment charge without a hosted gateway decision.
12. Distance fee values, maximum distance and more than one store. Services are decided (free only, Geoapify): [DISTANCE-FEE-DECISIONS.md](DISTANCE-FEE-DECISIONS.md).
