# PasaBuy • Trento pilot

Run a product-first, cash-on-delivery pilot on one host. The browser adapts to phone, tablet and desktop layouts. Customers, riders and administrators share the same API and persistent SQLite database. The app uses sample shops, products and photos. It does not contact real merchants.

## Start locally

Use Node 24.7 or later in the Node 24 series. Tested with 24.15. In PowerShell, run the following from this folder on a fresh checkout.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Open [PasaBuy](http://127.0.0.1:3000/). With dependencies installed, `npm.cmd run dev` builds and starts the same service. Stop the foreground server with Ctrl+C. Rebuild after client changes. The server binds to loopback by default. Set PORT to change the port.

**Database upgrades.** Schema migrations in `server/migrations.js` run automatically at startup, before seeding or accepting requests, and are recorded in `schema_migrations`. Existing pilot databases upgrade in place. Read [docs/BACKUP-AND-RECOVERY.md](docs/BACKUP-AND-RECOVERY.md) before upgrading, restoring or recovering a real database.

**First sign-in.** Choose Log in and then Customer, Rider or Admin. Customers register with a name, email, phone number and password. The server creates two random staff passwords on the first launch. Read **data/accounts.txt** locally. Each line contains the role's email and password. Store the credentials privately in a password manager, then remove the plaintext copy once safely stored. The app never serves this file. Do not share or commit the data directory. Use distinct browser profiles or devices for simultaneous sessions.

**Phone testing.** For a trusted private Wi-Fi network with synthetic accounts only, stop the loopback instance and run the following in a new PowerShell window.

```powershell
$env:HOST = '0.0.0.0'
npm.cmd start
```

On the phone open `http://<computer-LAN-IPv4>:3000`. The computer must remain on and the network must allow the connection. This exposes the pilot to other devices on that network. Do not forward the port to the Internet. Use HTTPS for real data and browser GPS. Manual pinning works without GPS. For deployment, terminate TLS with a trusted proxy, configure and verify origin and secure cookie handling for that deployment, and restrict access to the Node service. No public service is deployed here.

## Try a full delivery

1. **Admin** — review sample dishes and change availability, shop names and prices in Menu. In Fees, inspect the 28 tariffs and six charge definitions, weather switch, remote areas, Manila cutoff times and platform share. Save changes before generating a new quote. Set up named rider accounts in Riders.
2. **Customer** — search for “2 chicken burgers, 1 iced coffee”, compare each kitchen's coverage and add items. The bag keeps other shops' items for later. Choose a single shop for checkout. Tap the address control and place a pin near Trento Poblacion. Manual coordinates for testing are 8.0445, 126.0630. Enter a precise street address and optional directions. Confirm the pin, sign in and request an itemized quote. The server locks it for 300 seconds. Place the order once. A second COD order can be submitted only after the current order completes or closes.
3. **Rider** — claim the job. A rider can hold one active delivery at a time; complete or cancel it before claiming another. The full contact and pin become available after assignment. Use Directions to navigate. Mark arrival, review quantities and check the actual bill. Request customer approval before paying for an increase. Record the actual unit prices and merchant receipt reference after paying from personal cash. Report an eligible wait once after more than 30 minutes. An admin must confirm it. Big Volume requires an explicit mark.
4. **Customer** — review status and any price change in My orders. The app refreshes about every seven seconds. Pay the actual food bill plus applicable delivery charges at handoff.
5. **Rider** — enter the cash received, check change and complete delivery. The customer can save the itemized receipt. The rider can see earnings and outstanding advances.
6. **Admin** — filter completed orders by Philippine calendar date, inspect individual receipts and export CSV. Active and cancelled orders do not contribute to recognized totals.

### Revenue rules

The rider recovers the food advance. Net customer cash equals cash tendered less change. This equals food plus delivery charges. Platform revenue is the configured percentage of the entire delivery component, rounded to a centavo. Rider earnings are the remainder. The percentage snapshots with the quote. **Default share is 0%** pending a business decision. A ₱420 food bill with ₱45 delivery and a 20% example share means ₱465 collected, ₱420 recovered, ₱36 rider earnings and ₱9 platform revenue. Reports track allocated amounts. Actual remittance, unpaid losses, accounting profit and bank settlements require separate reconciliation.

## Map coverage and limits

The import uses 17 simplified barangay polygons with 18 tariff names. Only a unique recognized pin produces an automatic match. For the two Cuevas rates the customer must choose the correct subarea pending local verification. Multiple custom matches block checkout. In **Admin → Zones**, select a rate, tap successive map corners around the true service area, then save. One custom shape per tariff has precedence inside its boundary. Removing it restores default matching. Keep custom boundaries simple, avoid overlaps and check inside/outside pins. Locations without a match cannot be checked out.

**No default polygon** for Isdaon, Algon, Algon JJM, Onoman, Maitum, Sarmiento, Simulao, Babadan, Timberland, Lower / Upper Lucad. Add verified service areas before accepting these trips. Validate all presumed correspondences, including Pulang-lupa to Red Soil, Langkila-an to Langkilaan and town centers to their Poblacion polygons. Administrative polygons are approximations, not official price boundaries. Keep the delivery base at Trento Poblacion. Route length never changes the fixed fee.

Map tiles use [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via Leaflet and require Internet access. Observe the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and choose a production tile service before scaling. The app sends the selected pin to the local API. Visible tile requests go to OpenStreetMap. The rider's directions link opens Google Maps when selected.

### Before commercial operation

- Replace sample menu data. Verify service boundaries and schedules with dispatch, staff permissions and rider cash limits. Pilot ordering is one shop per delivery with manual kitchen coordination. No restaurant login, automatic merchant acceptance, continuous rider GPS, push notifications or payment gateway. Online and additional pickup rules are priced and tested for future use.
- Agree on a platform share, allocation of extras, dispute handling and recovery of money already advanced when a customer cannot pay. This version records a receipt reference and purchase details. It does not independently verify a merchant bill or resolve a failed delivery after purchase. Decline or escalate unsafe jobs outside the pilot.
- Review HTTPS, identity verification, privileged MFA, recovery and credential rotation, retention and backups before using real customer data. Isolate SQLite and staff credentials. Back up SQLite consistently including active WAL data using the procedure in [docs/BACKUP-AND-RECOVERY.md](docs/BACKUP-AND-RECOVERY.md). Move to managed PostgreSQL/PostGIS with background jobs for multiple service instances.
- Real reporting starts empty. Only the QA scripts create test buyers and test orders, in separate databases. Seed menu edits in server/menu.json only apply to new databases. Use admin settings for ongoing operations.

## Project status

See [docs/PROJECT-STATUS.md](docs/PROJECT-STATUS.md) for the takeover review, verification results, gaps against the blueprint and the development roadmap. [docs/handoffs/OPENCODE-HANDOFF.md](docs/handoffs/OPENCODE-HANDOFF.md) is the latest verified handoff state for the next coding agent.

## Checks

```powershell
npm.cmd test
npm.cmd run build
node qa/ops.mjs
```

The browser checks use an installed Chrome browser. Start `node qa/serve.mjs` in another terminal on port 3100, then run `node qa/browser.mjs` and `node qa/customer.mjs`. Set LIVE_TILES to 1 to require the external map tiles to render. The test server stores its own database under .superpowers/sdd/pilot/qa-db. Keep that local test directory private. The live app uses data/pasa-buy.sqlite.

## Source credits

Boundary files in server/areas.json are a selected subset of [faeldon/philippines-json-maps](https://github.com/faeldon/philippines-json-maps), from the NAMRIA / Philippine Statistics Authority and OCHA [Philippines administrative boundaries](https://data.humdata.org/dataset/cod-ab-phl), CC BY-IGO. We retained selected geometry and names and added pilot rate mappings. No endorsement implied.

Sample photos from [Unsplash](https://unsplash.com/license), delivered at menu size. File index and source below.

- [0.jpg](https://images.unsplash.com/photo-1568901346375-23c9450c58cd)
- [1.jpg](https://images.unsplash.com/photo-1628840042765-356cda07504e)
- [2.jpg](https://images.unsplash.com/photo-1517701604599-bb29b565090c)
- [3.jpg](https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec)
- [4.jpg](https://images.unsplash.com/photo-1573080496219-bb080dd4f877)
- [5.jpg](https://images.unsplash.com/photo-1585032226651-759b368d7246)
- [6.jpg](https://images.unsplash.com/photo-1603133872878-684f208fb84b)
- [7.jpg](https://images.unsplash.com/photo-1529193591184-b1d58069ecdd)
- [8.jpg](https://images.unsplash.com/photo-1563805042-7684c019e1cb)
- [9.jpg](https://images.unsplash.com/photo-1615297928064-24977384d0da)
- [10.jpg](https://images.unsplash.com/photo-1512152272829-e3139592d56f)
- [11.jpg](https://images.unsplash.com/photo-1550317138-10000687a72b)
