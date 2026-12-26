# PASA-BUY

A personal food-buying and delivery web app for Trento, Philippines, with cash on delivery. It works like Grab or Foodpanda without a menu: the customer lists what they want, a rider confirms the list with them, buys it with personal money, delivers it and collects cash.

It is not a restaurant marketplace. The customer pins the actual store to buy from and the delivery location. Never show a menu, catalog, cart or prices, and never require the customer to know prices. The only exception is a photo: the rider may send photos of the store's menu in the chat of one booking. They are never read, turned into items or prices, or used in another booking.

## Roles

- **Customer:** registers, sends a request, approves the final list, chats, pays on delivery. One active request at a time.
- **Rider:** account created by an admin. Accepts, buys, delivers, remits. One active trip at a time.
- **Admin:** monitors requests, cancels with a reason, sets fees and zones, manages riders and customers, records remittances.

Account rules:

- A customer is blocked automatically after 2 failed deliveries that were their fault (reason "Other" does not count). A blocked customer can finish a current booking but cannot send new requests. After an unblock, the next such failure blocks again. The phone number of a blocked or suspended account cannot register, and other customer accounts with that number cannot send requests either (decided 26 December 2026).
- A suspended rider is logged out and cannot log in. A rider with an active booking cannot be suspended.
- Forgotten password: the admin calls the registered number, then gives a one-time code that works for 30 minutes. An admin's email and password are changed only on the server computer (`npm.cmd run admin`).
- 10 wrong passwords or codes pause that account for 15 minutes, only for the network address that sent them.
- A rider goes online to see, accept and get alerts for new requests. Going offline is automatic 12 hours after going online and at logout. A trip in progress continues offline. Customers can send a request when nobody is online and see a notice.
- A customer can report a problem from acceptance until 24 hours after a booking ends, one open report at a time. Only the customer and admins see it, never the rider. The admin answers and closes it.
- An admin can pause the service or set daily opening hours. This stops new requests only; bookings in progress continue.
- Personal details, typed words and photos of a booking are removed 90 days after it ends (`server/privacy.js`). It waits for an open report, a missing remittance or a rider's shortage or excess. Items, prices and money stay.
- An admin can delete a customer or rider, never an admin and never with an active booking, an open report or an unpaid rider balance. A customer's booking details go at once, or as soon as they no longer wait. If the account was blocked, a hash of its number is kept and that number still cannot register.
- Sign-in lasts 30 days without use, 24 hours for admins. Every use starts the time again.

## Booking flow

| Status | What happens |
|---|---|
| `open` | The customer sent a list, a store pin and a delivery pin. Riders see the store but no customer details, and accept or reject. |
| `claimed` | A rider accepted. They call or chat, then send a final list with the highest expected prices. "Can't reach customer" reopens it for other riders. |
| `approval` | The customer agrees or sends it back with a reason. |
| `confirmed` | Agreed. The rider may buy. Any substitution, omission, addition or higher price goes back to `approval`. |
| `purchased` | Prices paid, receipt number and receipt photo are recorded. |
| `completed` | Cash and change are recorded. The booking is ready for remittance. |
| `cancelled` | By the customer or admin while `open`. After acceptance the customer can ask until the food is bought and an admin decides; no charge. After the customer agreed to the list, the admin must confirm that the rider has not paid. If the rider paid, the booking is not cancelled: the rider records the purchase and uses `failed` if the food is refused. By nobody after purchase. |
| `failed` | After purchase, the customer refused, could not pay or was not found. The rider reports it with a photo (an admin can without one). |

The customer can change a copy of the list from acceptance until the purchase is recorded (`change-list`). Before the agreement, the rider checks the changed list and sends it for approval again. After the agreement, the agreed list stays and the rider sees "Do not buy yet" until they answer: not paid (the new list needs a new agreement) or already paid (the agreed list stays, and it cannot be changed again by the customer).

An admin can move an accepted booking to another free rider. Before purchase it can also open again for everyone, and an agreed list stays agreed. After the customer agreed, the admin must confirm that the first rider has not paid; if they paid, they record the purchase first. When the rider already answered "already paid" to a changed list, the server refuses to cancel or move that booking until the purchase is recorded. After purchase the new rider first pays the old rider the receipt amount in cash, and earns the rider share on delivery.
When a rider cannot use their phone, an admin can record the purchase (only after the customer agreed) or the delivery for them, with a reason. The photo is optional then, and the money still belongs to the rider.
Admins see a warning when no rider accepts (10 min), when a step takes too long (30 min) or when every rider passed. Both times can be changed under Fees.

## Money

- Customer pays: actual food cost + delivery fee.
- Delivery fee, **decided direction:** calculated on the server from the road distance between the store pin and the delivery pin. **Not built yet:** the owner must first set the rates (`docs/DISTANCE-FEE-DECISIONS.md`). Do not invent values.
- Delivery fee, **until then:** fixed rate for one of 28 areas, day (06:00) or night (18:00) in Asia/Manila time, plus any extra charges.
- The quote is locked for exactly 300 seconds. Existing bookings always keep their fee.
- `platform = round(fee * share / 100)` and `riderPay = fee - platform`. The share is 25% of the delivery fee including extra charges, never of food. Each booking keeps the share it was quoted with.
- Food repays the rider and is never platform revenue. The rider remits only `platform`.
- Example: ₱420 food + ₱45 fee at a 25% share. The rider collects ₱465, keeps ₱420 + ₱33.75 and remits ₱11.25.
- The server finds the area from the pin. If the pin is outside every boundary, or boundaries overlap, no fee is shown and the request is blocked. Never guess an area or invent a boundary.
- The store must be within 10 km of Trento Poblacion in a straight line (can be changed under Fees). This never limits the delivery address.
- Food is limited per booking (₱1,000, can be changed under Fees). A booking keeps the limit it was quoted with.
- Failed delivery: nobody earns the fee. PASA-BUY repays the rider's food cost after an admin confirms having the food. It counts as a negative amount in the remittance, and the admin can pay it in cash.
- Money given back for a problem report is a record only: the admin pays it outside the app and PASA-BUY bears it. It never changes rider earnings, remittance or Revenue, and cannot exceed what the customer paid.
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
| `server/backup.js`, `server/errors.js` | Daily backups with an encrypted second copy; error log without personal details |
| `server/admin-cli.js` | Changes the admin's email or password on the computer |
| `server/privacy.js` | Removes old customer details and deleted accounts; runs at start and once a day |
| `server/alerts.js` | Saved alerts and push messages to phones |
| `server/geoapify.js` | Address of a pin and road routes from the Geoapify free plan; daily cap and cache |
| `shared/attention.js` | When a booking needs the admin |
| `shared/service.js` | Problem types; why the service is closed |
| `shared/report.js` | Trial report: requests, accepted, completed, failed, delivery time, repeat customers |
| `shared/route.js` | Store distance limit; distance off a route and distance left; next turn and when to speak it |
| `src/net.js` | All calls to the server: time limit, safe repeats, polling, unsent draft |
| `src/Tracking.jsx` | Rider navigation with turns and voice; live rider location for the customer and admin |
| `shared/requests.js` | Turns typed text into item rows, keeps manual edits; limits |
| `src/Storefront.jsx`, `src/Requests.jsx` | Customer Home with the pins and the list; My requests and one open booking |
| `src/Rider.jsx`, `shared/earnings.js` | Rider home, new request, trip steps, money, history; earnings and balance |
| `src/AdminHome.jsx`, `src/Bookings.jsx` | Admin Home; booking list, filters, search and one open booking |
| `src/OpsRequests.jsx`, `src/Remittance.jsx` | Forms used in a trip, a rider's past bookings; remittance |
| `server/timeline.js` | Turns saved events into the timeline of a booking, admins only |
| `src/MenuPhotos.jsx`, `src/MenuSender.jsx` | Menu photos with zoom and the customer's changed list; the rider's photo buttons and Retry |
| `src/RequestParts.jsx` | Lists, fees, receipt and chat shared by all roles |
| `src/Operations.jsx`, `src/ServiceSwitch.jsx` | Admin menu, revenue; open or paused in the header |
| `src/Incidents.jsx` | Which bookings need action, cancellation requests, failed deliveries, rider changes, recording a step for the rider |
| `src/People.jsx` | Rider and customer accounts, suspend or block, password reset codes |
| `src/Alerts.jsx`, `public/sw.js` | Alert message, sound, on/off switch, app installation; alerts while the app is closed |
| `src/Support.jsx`, `src/Reports.jsx` | Support contact and customer reports; one report for the admin |
| `src/SystemStatus.jsx` | Backup and server error notices for admins |
| `test/`, `qa/` | Server tests; browser checks using Chrome |

Each request is one JSON snapshot in the `requests` table. Menu photos are in `message_photos`, at most 10 for one rider in one booking, and go when their chat message is removed. `request` is the original list, `proposal` awaits approval, `agreed` was approved, and `purchase` is what was paid. Every action is also written to `events`.

## Commands

```powershell
npm.cmd ci
npm.cmd run dev      # build and start on http://127.0.0.1:3000
npm.cmd test
npm.cmd run build
node qa/requests.mjs # full booking in Chrome; run the build first
node qa/pins.mjs     # delivery pin and fee display
node qa/navigation.mjs # rider navigation and live location
node qa/ops.mjs
node qa/incidents.mjs # no rider, cancel request, rider change, failed delivery, dead phone
node qa/people.mjs   # riders, customers, calling, password reset
node qa/menu.mjs     # menu photos, changed list, paid or not paid
node qa/signal.mjs   # lost replies, kept draft, no duplicates
node qa/alerts.mjs   # online switch, alerts, unread chat, one-tap replies
node qa/reports.mjs  # problem reports, pause, support contact, offline page
node qa/system.mjs   # backup warning, error list, security headers
powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1 status # install, remove: start by itself (off)
npm.cmd run backup   # back up the live database now
npm.cmd run admin -- email you@example.com # change the admin's sign-in email
npm.cmd run admin -- password # make a new admin password, shown once
```

Start `node qa/serve.mjs` (port 3100) before `qa/browser.mjs`, `qa/customer.mjs` and `qa/accounts.mjs`. If 3100 is in use, set `PORT` for the server and `URL` for the scripts.

## Rules that must not be broken

1. Nothing is bought before the customer agrees to the exact list. Never substitute silently.
2. Never change `request.request`, the customer's original list. A list the customer changed later is `wanted`, or `listAsk` while the rider must answer. The only exception is its removal by `server/privacy.js`. A new place that stores customer details must be cleaned there too, and the notice in `src/Support.jsx` must stay true.
3. Riders must not receive customer name, phone, address, notes or pin before accepting. They lose these details and the chat 24 hours after the booking ends. The customer sees the rider's number from acceptance until the same time.
4. Money is whole centavos. Prices, fees and permissions are decided on the server.
5. Never edit or reorder migrations 1–12. Add a new one, and back up the live database before upgrading it.
6. Never use `data/pasa-buy.sqlite` for tests. Never commit or share `data/`, `backups/` or `.superpowers/`; `data/accounts.txt` holds staff passwords and `data/backup-key.txt` opens the encrypted backups.
7. Do not expand the legacy menu and order code, but keep its tests passing.
8. Use only free services that need no credit card. Keep `GEOAPIFY_KEY` in `.env`, never in the client or Git. If a limit is reached or a service is down, never charge or guess.
9. A rider's live location is visible only to that booking's customer and admins, is never stored, and ends with the booking.
10. An action that must happen once goes through `send()` in `src/net.js` and `once()` in `server/app.js`, so a repeat after a lost reply counts once.
11. Alerts never contain customer details or chat text. A push message is empty: the phone asks the server for the text. The push key stays in the `config` table.
12. Ask the owner about undecided business rules. Do not invent them.

## Not built or undecided

- **Undecided:** distance fee values, requests with more than one store, pins outside coverage or close to an area edge (see `docs/DELIVERY-AREAS.md`), a privacy notice for riders.
- **Not built:** distance-based fee, tracking with the screen off, offline maps, online payment, phone verification, SMS alerts, self-service password recovery, changing your own password, rider problem reports, long-waiting charge for requests.
- Runs locally on one computer. It is not publicly deployed; the owner has not chosen an address (`docs/GO-LIVE.md`).

## More detail

- `DESIGN.md`: red theme, layout and component rules; read before changing any screen
- `docs/USER-MANUAL.md`: manual for customers, riders and admins; update it, its pictures and its PDF when a screen changes
- `docs/PERSONAL-SHOPPING.md`: flow, roadmap, open decisions
- `docs/handoffs/OPENCODE-HANDOFF.md`: latest state and next task
- `docs/DISTANCE-FEE-DECISIONS.md`: distance fee decisions, map services and key, phone testing over HTTPS
- `docs/DELIVERY-AREAS.md`: mapped, missing and unverified areas
- `docs/GO-LIVE.md`: costs, public IP check, start by itself, address, monitor and trial checklist
- `docs/PHONE-TEST-CHECKLIST.md`: test on real phones on Trento roads
- `docs/BACKUP-AND-RECOVERY.md`: automatic backups, backup key, restore, error log
- `docs/DASHBOARD-DESIGN.md`: approved design of the rider and admin screens; both parts are built
- `docs/FEATURE-ROADMAP.md`: planned features by stage; build only the stages the owner approved
