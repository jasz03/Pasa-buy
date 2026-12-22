# PASA-BUY — Agent handoff

**Last updated:** 22 December 2026
**Branch:** `main` (no Git remote configured)
**Latest code commit:** `feat(navigation): add free addresses, rider navigation and live location`

Read [PERSONAL-SHOPPING.md](../PERSONAL-SHOPPING.md) first: section 2.7 describes the flow, section 3 the status and section 4 the open owner decisions. Then read [PROJECT-STATUS.md](../PROJECT-STATUS.md) section 13 and [BACKUP-AND-RECOVERY.md](../BACKUP-AND-RECOVERY.md).

## Latest change: red design and full-screen map

- The customer, rider and admin screens follow a delivery-app layout with a red theme. Rules and tokens are in `DESIGN.md`.
- Every map has Expand map. Escape closes only the large map, not the dialog. `qa/pins.mjs` checks this.
- Customers on phones have a bottom navigation; Log out is under Account there.
- No server, price, permission or database change. `public/ride.svg` and `public/empty.svg` are no longer used.

## Before that: addresses, rider navigation, live location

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

- `npm test`: 51/51 pass. `npm run build`: pass.
- `qa/requests.mjs`, `navigation.mjs`, `pins.mjs`, `ops.mjs`, `browser.mjs`, `accounts.mjs`, `customer.mjs`: all pass. The last three need `node qa/serve.mjs` on port 3100. The checks are independent and can run in parallel, except run `accounts` after `browser`.
- The live database was backed up to `backups/pasa-buy-2026-12-22T07-20-00-351Z.sqlite` (integrity ok, 3 users). The live database is now on migration 5 with a 25% share.

## Not built

- Long Waiting Time charge for requests, image messages, item photos, and a formal customer verify or report-issue button.
- Push or SMS notifications: screens poll every 5–7 seconds.
- Customer management, rider suspension, password recovery, phone verification, audit timeline, retention rules.
- Retirement of the legacy menu and order screens. State and history lists are not paginated.

## Owner decisions still needed

Decided: riders keep 75% of the delivery fee and remit 25%. Open: pins outside coverage or near an area edge, the ten unmapped areas ([DELIVERY-AREAS.md](../DELIVERY-AREAS.md)), a customer who refuses to pay after purchase, cancellation after purchase, and photo and chat retention. See PERSONAL-SHOPPING.md section 4.

## Ready-to-copy continuation prompt

```text
Continue PASA-BUY in D:\PASA-BUY on branch main; do not rebuild it. Read docs/handoffs/OPENCODE-HANDOFF.md, docs/PERSONAL-SHOPPING.md and docs/PROJECT-STATUS.md section 13. Confirm the baseline with git status, npm test (51/51) and npm run build.

Next task: if docs/DISTANCE-FEE-DECISIONS.md is filled in, build the distance fee. Otherwise finish Milestone 6 (customer verification). After purchase the customer can confirm the itemised purchase or report an issue with a reason; the rider and admin see it; admin can resolve it with a note. Do not decide refund or non-payment rules: ask the owner. Also add the Long Waiting Time charge to requests using the existing rule (over 30 minutes at the store, rider requests, admin confirms, once only).

Rules: never edit migrations 1-5, append new ones. Keep the 28 fixed rates until the distance fee is built, 300-second quote, six charges, centavos and Asia/Manila time. request.request is immutable. Nothing is bought before the customer agrees. Food is reimbursement, never revenue. Riders see no customer details before accepting. Use temporary databases for tests, back up the live database before migrating it, never force-push or discard changes. Add tests, run all QA scripts, update the docs and this handoff, commit, then stop and report.
```
