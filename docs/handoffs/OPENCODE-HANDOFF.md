# PASA-BUY — Agent handoff

**Last updated:** 26 December 2026
**Branch:** `main` (remote `origin` on GitHub; push only when the owner asks)
**Latest code commit:** `feat(admin): add the trial report`

Read [PERSONAL-SHOPPING.md](../PERSONAL-SHOPPING.md) first: section 2.7 describes the flow, section 3 the status and section 4 the open owner decisions. Then read [PROJECT-STATUS.md](../PROJECT-STATUS.md) section 13 and [BACKUP-AND-RECOVERY.md](../BACKUP-AND-RECOVERY.md).

## Latest change: preparation of the invited trial

- H1 to H5 were checked again, see [AUDIT.md](../AUDIT.md). Two gaps were fixed. **H3:** `blockedNumbers()` in `server/app.js` also stops existing customer accounts with a blocked number; the owner decided this. Deleting a blocked account blocks its twins by themselves, because the number is gone afterwards. **H4:** `saidPaid` in `server/requests.js` refuses `cancel` and `reassign` after the rider answered "already paid" for the current agreed list.
- **Trial report** under Money: `trialReport()` in `shared/report.js`, counted by the day a request was sent. Nothing new is stored. No migration.
- [GO-LIVE.md](../GO-LIVE.md) now has the costs, the public IP check and both address ways. New: [PHONE-TEST-CHECKLIST.md](../PHONE-TEST-CHECKLIST.md) and "Test a restore" in [BACKUP-AND-RECOVERY.md](../BACKUP-AND-RECOVERY.md).
- **Still open, all for the owner:** public IP check, address, autostart, real test restore, phone tests, admin email. The live database is at migration 8 and will be upgraded to 12 at the next start, so back it up first.
- The GitHub repository is public. Push only when the owner asks.

## Before that: an admin finishes a booking for a rider with a dead phone

- Audit problem M1. `purchase` and `deliver` now also accept an admin, who must give a `reason`. It is saved in `recorded` with the admin's name, shown in the timeline, and never sent to the customer or rider.
- All other rules stay: the customer must have agreed, no price above the agreed one, and the money belongs to the rider. The receipt photo is optional for an admin; without one `purchase.photo` is `false`.
- A purchase recorded by an admin also answers a waiting list change as "already paid". No migration.
- `qa/accounts.mjs` needs a test database without an active trip.

## Before that: menu photos and the customer's changed list

- The rider sends photos of the store's menu in the chat, from acceptance until the purchase. Each is a chat message with a row in `message_photos` (migration 12, runs at the next server start). At most 10 per rider in a booking and 400,000 base64 letters each (about 300 KB); the phone makes them smaller first. They are photos only and are never turned into items or prices.
- `GET /api/requests/:id/photos/:message` follows the rules of the chat: that booking's customer, rider and admins. A replacement rider does not get the earlier rider's photos, and a rider gets none 24 hours after the end.
- `change-list` (customer) saves a copy as `wanted`. The original `request.request` does not change. `propose` needs `wantedId`, so a rider cannot send a list made before the newest change.
- In `confirmed` it saves only `listAsk`. The agreed list stays, and `propose` and `purchase` are refused until the rider answers with `take-change` (`notPaid: true`) or `keep-list` (already paid). After `keep-list` the customer cannot change that agreed list again. An admin sees a waiting change but cannot answer it for the rider.
- A move to another rider keeps the waiting change; opening the booking again uses it as the list. `server/privacy.js` removes `wanted`, `listAsk` and `listAsks`, and the photos go with the messages.
- New bookings keep their `foodLimit`, so both screens can show it. The server still decides.
- The privacy notice now also names photos of store menus.
- Fixed on the way: the page went blank when an alert arrived in the moment a dialog closed (`src/Alerts.jsx`).
- Not tested on a real phone: camera, two-finger zoom and weak signal.

## Before that: fixes from the audit

The owner approved H1 to H5 of [AUDIT.md](../AUDIT.md), one commit each.

- **H1:** wrong passwords and reset codes are counted for each email and network address together (`tryKey` in `server/app.js`), so nobody can lock the admin out from another place. Someone with many addresses gets 10 tries from each. `server/admin-cli.js` changes the admin's email or password on the computer. The live admin email was not changed.
- **H2:** a store pin farther than `settings.limits.storeKm` (10) from `base` in `shared/route.js` is refused, by the server and in the store dialog. The distance is a straight line. Migration 11 adds the setting at the next server start. A quote made just before a change stays valid for its 300 seconds.
- **H4:** `mayHavePaid()` in `shared/attention.js` is true once the customer agreed to any list. Then `cancel` needs `notPaid: true`, which is saved in the booking and shown in its timeline. "Rider already paid" is a declined cancellation. `reassign` before purchase needs the same `notPaid: true`, saved in the handover.
- **H3:** sign-up refuses a number that belongs to a blocked or suspended account, however it is written (`phoneKey` in `server/app.js`). Numbers are not verified, so another number still works. Existing accounts with the same number are not blocked.
- **H5:** `server/privacy.js` removes details at every start and once a day, and when an admin deletes an account. It also cleans the copies in `events`, `quotes`, `reports` and `alerts`. A deleted account keeps its row with the role `deleted`, because money records point to it. Hashes of blocked numbers are in the `config` table (`blockedPhones`). No migration was needed. The rider balance that delays removal is only a shortage or excess from earlier remittances, not today's unremitted bookings.

## Before that: clean white redesign, admin part

- All three roles now have the clean white look. The owner approved the admin part on 23 December 2026, so the redesign is complete.
- Client only: no change in the server, database, money or privacy. Differences from the mockups are in [DASHBOARD-DESIGN.md](../DASHBOARD-DESIGN.md) under Admin.
- `Remittance` shows one rider at a time; the chosen rider is `target` in `src/Operations.jsx`. `RiderAccount` is still shared with the rider's Money screen.
- `Reassign` is inside the warning of a booking that is not moving, and at the bottom of other bookings.
- Admins see the connection error inside the page with the time of the numbers; customers and riders see it above the page with the support contact.

## Before that: clean white redesign, rider part

- Client only: no change in the server, database, money or privacy. Differences from the mockups are in [DASHBOARD-DESIGN.md](../DASHBOARD-DESIGN.md) under Rider.
- `useAction()` in `src/OpsRequests.jsx` now also gives `again`, the action that got no reply, so its own button says Try again.
- Folded fields open themselves when they are wrong (`openInvalid`). Without this, the browser would refuse to send and show nothing.
- Not tested on a real phone, in sunlight or with one hand.

## Before that: clean white redesign, customer part

- Design: [DASHBOARD-DESIGN.md](../DASHBOARD-DESIGN.md), section Redesign. Plan: [2026-12-23-redesign.md](../superpowers/plans/2026-12-23-redesign.md). Order: customer (built), rider (built), admin (built). **Stop for the owner's review after each.**
- Client only: no change in the server, database, money or privacy.
- `src/Storefront.jsx` is Home and the list; `src/Requests.jsx` is My requests and one booking. `sheet` in `src/main.jsx` still says which screen is open.
- Not tested on a real phone.

## Before that: admin screens

- Part 2 of [DASHBOARD-DESIGN.md](../DASHBOARD-DESIGN.md) (improvements 2, 4, 5 and 8). Improvements 9 to 12 are not approved.
- Menu: Home, Bookings, Money, People, Settings. Reports are inside their booking. Old orders and the old menu are under Settings.
- `GET /api/requests/:id/timeline` (admins only) reads the `events` table. No migration. The rider list for admins now has phone numbers.
- `RequestTicket` is now only for a rider's past bookings. The admin's view is `Booking` in `src/Bookings.jsx`.
- Not tested on a real phone.

## Before that: rider screens

- Part 1 of [DASHBOARD-DESIGN.md](../DASHBOARD-DESIGN.md) (improvements 1, 3, 6 and 7).
- `src/Rider.jsx` has Home, Money, History, the opened request and the trip. `RequestTicket` is now for the admin and for finished bookings only.
- During a trip `RiderNavigation` is hidden, never removed, or the customer would lose the live position. The forms are hidden in the same way, so typed prices are kept.
- `shared/earnings.js` counts days in Manila time. The server and database did not change.
- Not tested on a real phone, in sunlight or with one hand. The food limit on a new request is the current one from Fees; the server still checks the limit the booking was quoted with.

## Before that: clearer admin warnings

- `attention()` now returns `{ kind, detail }`; titles and advice are in `attentionKinds`. `reasonText()` has no waiting time in it, because the server sends one alert for each text.
- Open on a warning selects the Requests or Reports tab, then scrolls to that booking.

## Before that: rider directions and voice

- The owner chose to improve the web app instead of an Android app: riders keep the screen on, and a short tracking pause is acceptable. See the [design](../superpowers/specs/2026-12-23-rider-navigation-design.md).
- `readRoute()` returns `steps`; if one step is broken it returns none, and the route line still works. `nextTurn()` and `cue()` in `shared/route.js` decide the turn and the speech. `useVoice()` in `src/Tracking.jsx` speaks.
- Speech never contains a customer name or address. It is silent when GPS accuracy is worse than 100 m.
- Checked with a simulated GPS and voice, and one real Geoapify route in Trento. Real voice, motorcycle use and iPhone are **not tested**.

## Before that: Stage 7 preparation

- R1, R4, A14 and R19 are **not finished**: they wait for the owner's address, phone tests and trial. Everything left is in [GO-LIVE.md](../GO-LIVE.md). Do not set up an address, account or scheduled task without the owner's word.
- Checked through a Cloudflare Quick Tunnel to the test server: sign-in, secure cookies, the real Geoapify key and one real push. No phone was used.
- `GET /api/health` reads the database and is public. `scripts/autostart.ps1` adds a scheduled task; its `run` part was tested, the task itself was not registered.
- **Stage 8 and later are not approved.** No migration.

## Before that: Stage 6 of the feature roadmap

- Built C11, A8, C12 and A5. The owner's answers are in section 10 of [FEATURE-ROADMAP.md](../FEATURE-ROADMAP.md).
- Reports are in their own `reports` table, not in the request snapshot, so a rider's view cannot contain them. `visibleReports()` in `server/app.js` adds them for the customer and admins. Private notes go to admins only.
- Endpoints: `POST /api/requests/:id/report` (customer), `POST /api/reports/:id/notes` and `close` (admin), `PUT /api/service` (admin).
- Pause, hours and support contact are the `service` entry in `config`, apart from the fees, so an old Fees form cannot undo a pause. `closedText()` in `shared/service.js` gives the message, and `state.service.closed` carries it to the screens.
- A pause also refuses a quote that is still valid. The old menu order API is not affected; no screen uses it for new orders.
- The support contact is kept on each phone. `public/sw.js` shows it when the page cannot be opened. This needs HTTPS (or `localhost`) and one earlier visit.
- Reports from riders (D13) belong to Stage 8. Reports have no photo.
- Migrations 9 and 10 run at the next server start.

## Before that: Stage 5 of the feature roadmap

- Built R18, C3, D1, D2 and C6. The owner's four answers are in section 10 of [FEATURE-ROADMAP.md](../FEATURE-ROADMAP.md).
- `announce()`, `offerJob()` and `warnAdmins()` in `server/app.js` decide who is told what. `server/alerts.js` saves the alert in the same transaction and sends the push after it. A failed push is logged and never stops an action.
- A push message has no content, so Google, Apple, Mozilla or Microsoft see only that a phone was woken. `public/sw.js` then asks `POST /api/alerts` for the text. Only those four services are accepted as addresses.
- No package was added: the VAPID signature uses `node:crypto`.
- A phone's alerts and a rider's online time belong to the login session. Logout, suspension or a new password ends both.
- An open app shows the newest `alert` from `/api/state` with a sound. Admins are told once per problem and step; a timer checks every minute.
- "Rider is near" needs the rider's live location, so it is sent only while the rider's navigation is open.
- Push needs HTTPS (or `localhost`), and on iPhone the installed app. A real push through Google reached desktop Chrome over an HTTPS test link on 23 December 2026. Not yet tested on a phone or through Apple.
- Migration 9 runs at the next server start. Riders must tap Go online after it.

## Before that: Stage 4 of the feature roadmap

- Built R8, R9, R10 and R11.
- `src/net.js`: `api()` gives up after 12 seconds. `send()` is for actions: it repeats up to twice after a lost reply (60 seconds each with a photo), never after a refusal, and always with the same `Idempotency-Key`.
- `once()` in `server/app.js` saves that number in `sent_actions` in the same transaction as the action, for 24 hours. A repeat returns `{ repeated: true }`. It covers request actions, chat and remittances. A new request is protected by its quote instead: one request per quote.
- `GET /api/state` has an `ETag`. Unchanged state returns 304 with the time in `X-Server-Time`. A new field that changes on every call would defeat this.
- `vite.config.js` writes `.br` and `.gz` copies. Files under `/assets/` are cached for a year because their names change with their content.
- `poll()` never overlaps itself. Pages refresh every 7 seconds, or 30 for a shopper with nothing in progress, or 60 while hidden.
- The unsent request is in `localStorage` under `pasabuy-draft`. Logging out removes it. Rider forms are not kept.
- Migration 8 runs at the next server start.

## Before that: Stage 3 of the feature roadmap

- Built A6, C4, A7, R5, R7 and R13. The owner's answers are in section 10 of [FEATURE-ROADMAP.md](../FEATURE-ROADMAP.md).
- `user_blocks` holds blocked customers and suspended riders. `password_resets` holds one hashed code per person.
- Admin endpoints: `GET /api/customers`, `PUT /api/staff/:id` (phone), `POST /api/users/:id/block`, `unblock` and `reset-code`. Public: `POST /api/reset-password`. Signed in: `POST /api/logout-all`.
- `detailsOver` in `server/requests.js` decides when details and chat close. `chatClosed` tells the screens. Nothing is deleted: the admin still sees everything.
- Riders need a mobile number. Riders made before this have none until the admin adds it.
- An open screen refreshes by itself and counts as use, so an open admin dashboard stays signed in.
- Migration 7 runs at the next server start.

## Before that: Stage 2 of the feature roadmap

- Built D6, D7, C10, A2, A3 and A4. The owner's five answers are in section 10 of [FEATURE-ROADMAP.md](../FEATURE-ROADMAP.md).
- New request actions: `fail`, `settle`, `ask-cancel`, `decline-cancel`, `reassign`. New final status: `failed`.
- `settings.limits` holds the food limit and warning minutes. Settings saved with older quotes do not have it, so `validateSettings` does not require it.
- `movedAt` is the time a booking entered its step; `shared/attention.js` uses it.
- Migration 6 runs at the next server start. `remittances.paid` is cash paid to a rider; the balance is due − received + paid.

## Before that: Stage 1 of the feature roadmap

- Built R2, R3, R14 and R15 from [FEATURE-ROADMAP.md](../FEATURE-ROADMAP.md). Ask the owner before starting a new stage.
- Backups: `server/backup.js`, started only by `server/index.js`. The owner chose OneDrive for the encrypted second copy. Details and the key are in [BACKUP-AND-RECOVERY.md](../BACKUP-AND-RECOVERY.md).
- Errors: `server/errors.js` writes `data/errors.log`. `GET /api/system` (admin) returns backup status and errors from the last 24 hours.
- Security headers are set in `server/app.js` (`pageHeaders`). A new outside resource, such as another map server, must be added to the content policy. Avoid inline scripts and styles.
- Sign-in: 10 failed tries for one email pause it for 15 minutes, in memory. Someone who knows an email can cause that pause on purpose.
- No migration, price or permission change.

## Before that: red design and full-screen map

- The customer, rider and admin screens follow a delivery-app layout with a red theme. Rules and tokens are in `DESIGN.md`.
- Every map has Expand map. Escape closes only the large map, not the dialog. `qa/pins.mjs` checks this.
- Customers on phones have a bottom navigation; Log out is under Account there.
- No server, price, permission or database change. `public/ride.svg` and `public/empty.svg` are no longer used.

## Earlier: addresses, rider navigation, live location

- `server/geoapify.js` (needs `GEOAPIFY_KEY` in `.env`), `src/Tracking.jsx`, `shared/route.js`, `qa/navigation.mjs`.
- Endpoints: `POST` and `GET /api/requests/:id/location`, `POST /api/requests/:id/route`, `POST /api/address`.
- Tested with stand-in services. Not yet tested with a real key or phone.

## Earlier: store pin and live item list

- Quotes and requests carry `store` (name, pin, address). Requests made before this have no `store`; screens handle that.
- `mergeItems` in `shared/requests.js` updates item rows without losing manual edits.
- No new migration.
- **Next:** the distance fee, only after the owner fills in [DISTANCE-FEE-DECISIONS.md](../DISTANCE-FEE-DECISIONS.md).

## What changed before

The owner asked for the whole journey to work, so milestones 2–5 and 7 were delivered together, with parts of 6, 8 and 9.

| File | Role |
|---|---|
| `server/requests.js` | `transitionRequest` state machine and `viewRequest` privacy filter |
| `server/app.js` | Request actions, chat, receipt and remittance endpoints; shared one-active-trip check |
| `server/migrations.js` | Migration 4: messages, receipts, remittances |
| `src/RequestParts.jsx` | Lists, fees, receipt and chat shared by customer and staff |
| `src/OpsRequests.jsx`, `src/Remittance.jsx` | Rider and admin screens |
| `src/Storefront.jsx` | Customer approval, purchase and chat |
| `test/fulfilment.test.js`, `qa/requests.mjs` | Server tests and three-user browser journey |

## Verification (22 December 2026, Node 24.15.0)

- `npm test`: 74/74 pass. `npm run build`: pass.
- `qa/requests.mjs`, `navigation.mjs`, `pins.mjs`, `ops.mjs`, `browser.mjs`, `accounts.mjs`, `customer.mjs`, `system.mjs`, `incidents.mjs`, `people.mjs`, `signal.mjs`: all pass. `browser`, `accounts` and `customer` need `node qa/serve.mjs` on port 3100, or another port through `PORT` and `URL`. The checks are independent and can run in parallel, except run `accounts` after `browser`.
- The live database was backed up to `backups/pasa-buy-2026-12-22T10-12-37-090Z.sqlite` before Stage 6, and the upgrade to migrations 9 and 10 was rehearsed on a copy of it. The live database is upgraded at its next server start.

## Not built

- Long Waiting Time charge for requests, item photos, and a formal customer verify or report-issue button.
- Push or SMS notifications: open screens poll every 5–30 seconds.
- Self-service password recovery, changing your own password, phone verification, audit timeline.
- Retirement of the legacy menu and order screens. State and history lists are not paginated.

## Owner decisions still needed

Decided: riders keep 75% of the delivery fee and remit 25%. Open: pins outside coverage or near an area edge, the ten unmapped areas ([DELIVERY-AREAS.md](../DELIVERY-AREAS.md)), and photo and chat retention. See PERSONAL-SHOPPING.md section 4.

## Ready-to-copy continuation prompt

```text
Continue PASA-BUY in D:\PASA-BUY on branch main; do not rebuild it. Read docs/handoffs/OPENCODE-HANDOFF.md, docs/PERSONAL-SHOPPING.md and docs/PROJECT-STATUS.md section 13. Confirm the baseline with git status, npm test (74/74) and npm run build.

Read docs/FEATURE-ROADMAP.md and ask the owner which stage is approved. Earlier plan: if docs/DISTANCE-FEE-DECISIONS.md is filled in, build the distance fee. Otherwise finish Milestone 6 (customer verification). After purchase the customer can confirm the itemised purchase or report an issue with a reason; the rider and admin see it; admin can resolve it with a note. Do not decide refund or non-payment rules: ask the owner. Also add the Long Waiting Time charge to requests using the existing rule (over 30 minutes at the store, rider requests, admin confirms, once only).

Rules: never edit migrations 1-12, append new ones. Keep the 28 fixed rates until the distance fee is built, 300-second quote, six charges, centavos and Asia/Manila time. request.request is immutable. Nothing is bought before the customer agrees. Food is reimbursement, never revenue. Riders see no customer details before accepting. Use temporary databases for tests, back up the live database before migrating it, never force-push or discard changes. Add tests, run all QA scripts, update the docs and this handoff, commit, then stop and report.
```
