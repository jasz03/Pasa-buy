# PasaBuy • Trento pilot

PasaBuy is a personal food-buying and delivery service with cash on delivery on one host. The customer describes what they want. A rider buys it with personal funds, records the actual purchase and delivers it. The customer pays the actual food cost plus the fixed delivery fee on handoff. The browser adapts to phone, tablet and desktop layouts. Customers, riders and administrators share the same API and persistent SQLite database.

**Current state:** the full cash-on-delivery journey works: the customer lists what they want, a rider accepts, both agree on a final priced list, the rider buys and photographs the receipt, delivers, collects cash, and the admin records the remittance. Details and remaining work are in [docs/PERSONAL-SHOPPING.md](docs/PERSONAL-SHOPPING.md). The old menu and staff order screens remain for legacy data and tests only.

## Start locally

Use Node 24.7 or later in the Node 24 series. Tested with 24.15. In PowerShell, run the following from this folder on a fresh checkout.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Open [PasaBuy](http://127.0.0.1:3000/). With dependencies installed, `npm.cmd run dev` builds and starts the same service. Stop the foreground server with Ctrl+C. Rebuild after client changes. The server binds to loopback by default. Set PORT to change the port. Behind an HTTPS proxy, set TRUST_PROXY to the proxy address (for example 127.0.0.1); otherwise sign-in is refused.

**Database upgrades.** Schema migrations in `server/migrations.js` run automatically at startup, before seeding or accepting requests, and are recorded in `schema_migrations`. Migration 3 adds the `requests` table for personal shopping requests. Existing pilot databases upgrade in place. Read [docs/BACKUP-AND-RECOVERY.md](docs/BACKUP-AND-RECOVERY.md) before upgrading, restoring or recovering a real database.

**First sign-in.** Choose Log in and then Customer, Rider or Admin. Customers register with a name, email, phone number and password. The server creates two random staff passwords on the first launch. Read **data/accounts.txt** locally. Each line contains the role's email and password. Store the credentials privately in a password manager, then remove the plaintext copy once safely stored. The app never serves this file. Do not share or commit the data directory. Use distinct browser profiles or devices for simultaneous sessions.

**Phone testing.** For a trusted private Wi-Fi network with synthetic accounts only, stop the loopback instance and run the following in a new PowerShell window.

```powershell
$env:HOST = '0.0.0.0'
npm.cmd start
```

On the phone open `http://<computer-LAN-IPv4>:3000`. The computer must remain on and the network must allow the connection. This exposes the pilot to other devices on that network. Do not forward the port to the Internet. Use HTTPS for real data and browser GPS. Manual pinning works without GPS. For deployment, terminate TLS with a trusted proxy, configure and verify origin and secure cookie handling for that deployment, and restrict access to the Node service. No public service is deployed here.

## Try a personal shopping request

1. **Customer** — open the homepage, **“What would you like us to buy for you?”**. Type or paste the request, for example:

   ```text
   Please buy the following:
   - 2 Chicken Burgers
   - 1 Large Pepperoni Pizza
   - 3 Iced Coffees
   - 1 Large Fries

   Please make sure the drinks have less sugar.
   ```

   The form shows editable item rows. For each item you can add an optional preferred store/restaurant, brand, size, flavor, special instructions and acceptable alternative. You do not need to know any food prices.
2. **Store and location** — choose **Set store location**, pin the store and enter its name. Then choose **Set delivery location** and place a pin near Trento Poblacion (manual test coordinates: 8.0445, 126.0630), use GPS, or enter coordinates. Add a street address, landmark and delivery notes. The server resolves the fixed service area and shows the day/night delivery fee.
3. **Send** — sign in or create a customer account, then press **Send Shopping Request**. The server locks the delivery fee from a 300-second quote and creates a request with reference `PB-YYYYMMDD-XXXX`. The original text is kept verbatim and the structured items are stored separately. The request is saved with status `open` and an audit event.
4. **My requests** — see your request reference, status, original request, structured items, delivery fee and a **Cancel request** button while the request is still open. You can have only one active request at a time. A new request can be sent after the current one is completed or cancelled.
5. **Rider** — signs in, sees open requests without customer details, then accepts or rejects. After accepting, the rider can call or chat, enters the highest expected price per item, and sends the final list. **Can't reach customer** returns the request to other riders.
6. **Agree** — the customer presses **Yes, buy this list** or asks for changes. Nothing can be bought before that. Any later change, substitution or higher price needs a new agreement.
7. **Buy and deliver** — the rider records the prices paid, receipt number and receipt photo, then collects the actual food cost plus delivery and enters the cash received.
8. **Remit** — Admin → **Remittance** lists each rider's completed bookings and the amount due. A booking can be remitted once. A short or excess amount needs a note and stays on the rider's balance.

**Legacy pilot screens:** Admin → Fees, Zones, Menu and Riders plus the old rider/admin order screens still use the previous menu-based order API for legacy data and regression tests. The Menu tab is deprecated and will be retired with the new admin dashboard.

### Revenue rules

Food is reimbursement to the rider for the actual receipt, never platform revenue. In the personal shopping model the food amount comes only from the rider's recorded actual purchase; at request time food and total are unset and the delivery fee is fixed from the 28 service areas. Net customer cash equals cash tendered less change. Platform revenue is the configured percentage of the entire delivery component, rounded to a centavo. Rider earnings are the remainder of the delivery component. The percentage snapshots with the quote. **The platform share is 25%** of the delivery fee including extra charges, never of food. A ₱420 food bill with ₱45 delivery means ₱465 collected, ₱420 recovered, ₱33.75 rider earnings and ₱11.25 remitted to the platform. Migration 5 sets this once; Admin → Fees can change it for new bookings. Reports track allocated amounts. Actual remittance, unpaid losses, accounting profit and bank settlements require separate reconciliation.

## Map coverage and limits

The import uses 17 simplified barangay polygons with 18 tariff names. Only a unique recognized pin produces an automatic match. For the two Cuevas rates the customer must choose the correct subarea pending local verification. Multiple custom matches block checkout. In **Admin → Zones**, select a rate, tap successive map corners around the true service area, then save. One custom shape per tariff has precedence inside its boundary. Removing it restores default matching. Keep custom boundaries simple, avoid overlaps and check inside/outside pins. Locations without a match cannot be checked out.

The delivery fee will later depend on road distance; see [docs/DISTANCE-FEE-DECISIONS.md](docs/DISTANCE-FEE-DECISIONS.md), which also explains the free Geoapify key for addresses and routes, and testing on a phone over HTTPS. See [docs/DELIVERY-AREAS.md](docs/DELIVERY-AREAS.md) for the full list to confirm. **No default polygon** for Isdaon, Algon, Algon JJM, Onoman, Maitum, Sarmiento, Simulao, Babadan, Timberland, Lower / Upper Lucad. Add verified service areas before accepting these trips. Validate all presumed correspondences, including Pulang-lupa to Red Soil, Langkila-an to Langkilaan and town centers to their Poblacion polygons. Administrative polygons are approximations, not official price boundaries. Keep the delivery base at Trento Poblacion. Route length never changes the fixed fee.

Map tiles use [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via Leaflet and require Internet access. Observe the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and choose a production tile service before scaling. The app sends the selected pin to the local API. Visible tile requests go to OpenStreetMap. The rider's directions link opens Google Maps when selected.

### Before commercial operation

- Replace sample menu data. Verify service boundaries and schedules with dispatch, staff permissions and rider cash limits. Pilot ordering is one shop per delivery with manual kitchen coordination. No restaurant login, automatic merchant acceptance, continuous rider GPS, push notifications or payment gateway. Online and additional pickup rules are priced and tested for future use.
- Agree on dispute handling and recovery of money already advanced when a customer cannot pay. This version records a receipt reference and purchase details. It does not independently verify a merchant bill or resolve a failed delivery after purchase. Decline or escalate unsafe jobs outside the pilot.
- Review HTTPS, identity verification, privileged MFA, recovery and credential rotation, retention and backups before using real customer data. Isolate SQLite and staff credentials. The server backs up SQLite daily, with an encrypted second copy when `BACKUP_COPY_DIR` is set in `.env`; see [docs/BACKUP-AND-RECOVERY.md](docs/BACKUP-AND-RECOVERY.md) and keep the backup key off this computer. Move to managed PostgreSQL/PostGIS with background jobs for multiple service instances.
- Real reporting starts empty. Only the QA scripts create test buyers and test orders, in separate databases. Seed menu edits in server/menu.json only apply to new databases. Use admin settings for ongoing operations.

## Project status

See [docs/PROJECT-STATUS.md](docs/PROJECT-STATUS.md) for the full review, verification results and status, and [docs/PERSONAL-SHOPPING.md](docs/PERSONAL-SHOPPING.md) for the personal shopping architecture and revised roadmap. [docs/handoffs/OPENCODE-HANDOFF.md](docs/handoffs/OPENCODE-HANDOFF.md) is the latest verified handoff state for the next coding agent.

## Checks

```powershell
npm.cmd test
npm.cmd run build
node qa/ops.mjs
node qa/requests.mjs
node qa/pins.mjs
```

The browser checks use an installed Chrome browser. Start `node qa/serve.mjs` in another terminal on port 3100, then run `node qa/browser.mjs`, `node qa/accounts.mjs` and `node qa/customer.mjs`. `qa/browser.mjs` and `qa/customer.mjs` now exercise the personal shopping request flow; `qa/accounts.mjs` and `qa/ops.mjs` exercise the legacy staff screens. Set LIVE_TILES to 1 to require the external map tiles to render. The test server stores its own database under .superpowers/sdd/pilot/qa-db. Keep that local test directory private. The live app uses data/pasa-buy.sqlite.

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
