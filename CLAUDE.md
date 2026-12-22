# PASA-BUY

A personal food-buying and delivery web app for Trento, Philippines, with cash on delivery. It works like Grab or Foodpanda without a menu: the customer lists what they want, a rider confirms the list with them, buys it with personal money, delivers it and collects cash.

It is not a restaurant marketplace. Never require a customer to choose a restaurant, browse a catalog, use a cart or know prices.

## Roles

- **Customer:** registers, sends a request, approves the final list, chats, pays on delivery. One active request at a time.
- **Rider:** account created by an admin. Accepts, buys, delivers, remits. One active trip at a time.
- **Admin:** monitors requests, cancels with a reason, sets fees and zones, adds riders, records remittances.

## Booking flow

| Status | What happens |
|---|---|
| `open` | The customer sent a list and pin. Riders see it without customer details and accept or reject. |
| `claimed` | A rider accepted. They call or chat, then send a final list with the highest expected prices. "Can't reach customer" reopens it for other riders. |
| `approval` | The customer agrees or sends it back with a reason. |
| `confirmed` | Agreed. The rider may buy. Any substitution, omission, addition or higher price goes back to `approval`. |
| `purchased` | Prices paid, receipt number and receipt photo are recorded. |
| `completed` | Cash and change are recorded. The booking is ready for remittance. |
| `cancelled` | By the customer or admin while `open`; by an admin only after acceptance; by nobody after purchase. |

## Money

- Customer pays: actual food cost + delivery fee.
- Delivery fee: fixed rate for one of 28 areas, day (06:00) or night (18:00) in Asia/Manila time, plus any extra charges. Never based on distance. The quote is locked for exactly 300 seconds.
- `platform = round(fee * share / 100)` and `riderPay = fee - platform`. The share is 25% of the delivery fee including extra charges, never of food. Each booking keeps the share it was quoted with.
- Food repays the rider and is never platform revenue. The rider remits only `platform`.
- Example: ₱420 food + ₱45 fee at a 25% share. The rider collects ₱465, keeps ₱420 + ₱33.75 and remits ₱11.25.
- The server finds the area from the pin. If the pin is outside every boundary, or boundaries overlap, no fee is shown and the request is blocked. Never guess an area or invent a boundary.
- Each booking can be remitted once. A short or excess amount needs a note and stays on the rider's balance.

## Code map

Node 24.7+, Fastify, built-in SQLite, React, Vite, Leaflet. One server serves the API and the built client.

| Path | Purpose |
|---|---|
| `server/app.js` | Routes, login, validation, chat, receipts, remittances |
| `server/requests.js` | Booking state machine (`transitionRequest`) and privacy filter (`viewRequest`) |
| `server/pricing.js` | Rates, extra charges, quotes, area lookup |
| `server/migrations.js` | Database schema, append-only |
| `server/orders.js` | Old menu-based orders (legacy) |
| `shared/requests.js` | Turns typed text into item rows; limits |
| `src/Storefront.jsx` | Customer screens |
| `src/OpsRequests.jsx`, `src/Remittance.jsx` | Rider and admin request screens |
| `src/RequestParts.jsx` | Lists, fees, receipt and chat shared by all roles |
| `src/Operations.jsx` | Staff dashboard and tabs |
| `test/`, `qa/` | Server tests; browser checks using Chrome |

Each request is one JSON snapshot in the `requests` table. `request` is the original list, `proposal` awaits approval, `agreed` was approved, and `purchase` is what was paid. Every action is also written to `events`.

## Commands

```powershell
npm.cmd ci
npm.cmd run dev      # build and start on http://127.0.0.1:3000
npm.cmd test
npm.cmd run build
node qa/requests.mjs # full booking in Chrome; run the build first
node qa/pins.mjs     # delivery pin and fee display
node qa/ops.mjs
```

Start `node qa/serve.mjs` (port 3100) before `qa/browser.mjs`, `qa/customer.mjs` and `qa/accounts.mjs`.

## Rules that must not be broken

1. Nothing is bought before the customer agrees to the exact list. Never substitute silently.
2. Never change `request.request`, the customer's original list.
3. Riders must not receive customer name, phone, address, notes or pin before accepting.
4. Money is whole centavos. Prices, fees and permissions are decided on the server.
5. Never edit or reorder migrations 1–5. Add a new one, and back up the live database before upgrading it.
6. Never use `data/pasa-buy.sqlite` for tests. Never commit or share `data/`, `backups/` or `.superpowers/`; `data/accounts.txt` holds staff passwords.
7. Do not expand the legacy menu and order code, but keep its tests passing.
8. Ask the owner about undecided business rules. Do not invent them.

## Not built or undecided

- **Undecided:** pins outside coverage or close to an area edge (see `docs/DELIVERY-AREAS.md`), customers who refuse to pay after purchase, cancellation after purchase, how long to keep photos and chat.
- **Not built:** online payment, phone verification, push or SMS alerts, password recovery, rider suspension, customer issue reports, long-waiting charge for requests.
- Runs locally on one computer. It is not publicly deployed.

## More detail

- `docs/PERSONAL-SHOPPING.md`: flow, roadmap, open decisions
- `docs/handoffs/OPENCODE-HANDOFF.md`: latest state and next task
- `docs/DELIVERY-AREAS.md`: mapped, missing and unverified areas
- `docs/BACKUP-AND-RECOVERY.md`: backup and restore
