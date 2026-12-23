# Distance fee decisions, map services and phone testing

**Status, 22 December 2026:** address lookup, rider navigation and live location are built on free services. The distance fee is **not** built. The app still charges the fixed area fee until the owner answers section A. No rate is suggested here: blanks are for the owner to fill in.

## A. Fee rules

| # | Decision | Owner's answer |
|---|---|---|
| 1 | Base fare, day and night (₱) | |
| 2 | Distance included in the base fare (km) | |
| 3 | Rate per extra km, day and night (₱) | |
| 4 | Is a part of a km charged exactly, or rounded up to the next 0.5 or 1 km? | |
| 5 | Is the final fee rounded, for example to a whole peso or ₱5? | |
| 6 | Do 06:00 and 18:00 stay as the day and night start times? | |
| 7 | The 28-area rate sheet: remove it, keep it as a minimum fee, or keep it only for places the routing service cannot reach? | |
| 8 | Which of the six extra charges stay? "Separate store" depends on question 9. | |
| 9 | More than one store in a request: not allowed, or allowed with a limit and an extra charge? | |
| 10 | Maximum road distance from store to customer (km). Beyond it, refuse, or let an admin decide? | |
| 11 | Does the rider's distance to the store count? If yes, the fee is not known until a rider accepts, so the customer would need to approve it then. | |
| 12 | If the routing service is down or the free limit is reached | **Decided:** do not charge or guess. Show a clear message. |

## B. Services

**Decided 22 December 2026:** free services only. No paid plan and nothing that needs a credit card.

| Need | Service | Limit |
|---|---|---|
| Map | Leaflet with public OpenStreetMap tiles | Best effort, no guarantee. Access can be withdrawn. |
| Address of a pin, road route | [Geoapify free plan](https://www.geoapify.com/pricing/) | 3,000 credits a day, 5 requests a second. Commercial use allowed. One address or one route is 1 credit. |
| Turn-by-turn directions | Geoapify, in the same request as the route | No extra credit. English; no Filipino or Bisaya |
| Voice | The phone's own browser voice | No key and no cost |
| Backup | "Open in Google Maps" link | No key and no cost |
| Rider location | The phone's GPS and our own server | None |

- The key is `GEOAPIFY_KEY` in `.env`, which Git ignores. It is read only by the server (`server/geoapify.js`).
- The app stops itself at 2,900 requests a day. Address lookups stop at 2,000 so that riders keep getting routes. The count is saved in the database. The day changes at 00:00 UTC (08:00 in Manila); the provider does not state its own reset time.
- Results are cached in memory. A rider gets a new route only after leaving the route, and at most every 30 seconds.
- At the limit, or when the service is down, the screen says so. Typing the address and Google Maps still work.
- Every map shows the OpenStreetMap and "Powered by Geoapify" credits.
- Routes use Geoapify's motorcycle mode. Road data comes from OpenStreetMap, so check a few real Trento trips.
- Only map points are sent to Geoapify, never names, phone numbers or notes. Mention this in the privacy notice.

### Get the key

1. Register at [myprojects.geoapify.com](https://myprojects.geoapify.com/). No credit card is needed.
2. Create a project and open **API Keys**. A key is made automatically.
3. Paste it after `GEOAPIFY_KEY=` in `.env` in the project folder, then restart the app. Never share or commit this file.

### Live location rules

- Only the assigned rider can send a location. Only that booking's customer and admins can see it.
- The server keeps only the latest position, in memory. It is deleted when the booking is delivered, cancelled or given back.

## C. What a web app cannot do

- **Track the rider with the screen off,** or while the rider is in another app such as Google Maps or a phone call. Location updates pause or stop. The app can ask the phone to keep the screen on, but the phone can refuse, for example on low battery. Reliable background tracking needs a native Android or iPhone app.
- **Read location without HTTPS.** Only `localhost` is exempt.
- **Force location permission.** After a rider refuses, only the rider can change it in the browser settings.
- **Give accurate positions without a good GPS signal,** or load new map areas and routes without internet.
- **Match a native navigation app** for lane guidance, live traffic or a map that turns with the rider.

## D. Testing on a real phone over HTTPS, free

Use the test server (port 3100), not the live app: a tunnel puts it on the public internet.

| Option | Account | Notes |
|---|---|---|
| **[Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)** (recommended) | None | New address each time. Can ask visitors for an emailed code. For testing only. |
| [ngrok free plan](https://ngrok.com/docs/pricing-limits/free-plan-limits/) | Yes, no card | Address stays the same. 1 GB and 20,000 requests a month. Shows a warning page first. |
| [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) | Yes | Available on all plans, in beta. |

1. Install once: `winget install --id Cloudflare.cloudflared`
2. Terminal 1: `npm.cmd run build`, then `node --env-file-if-exists=.env qa/serve.mjs`
3. Terminal 2: `cloudflared tunnel --url http://localhost:3100`
4. Open the `https://….trycloudflare.com` address on the phone. Staff logins for this test database are in `.superpowers/sdd/pilot/qa-db/accounts.txt`.
5. Press Ctrl+C in both terminals when finished. The address then stops working.

`TRUST_PROXY=127.0.0.1` in `.env` is required, or sign-in fails through the tunnel.

Check on the phone: location prompt and denial, GPS accuracy while riding, weak signal, screen lock, battery use, dragging pins, and Google Maps opening. Daily use needs permanent HTTPS hosting; a quick tunnel is not meant for that.

## Sources

[Geoapify pricing](https://www.geoapify.com/pricing/) and [credit costs](https://www.geoapify.com/pricing-details/) · [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/) · [Screen Wake Lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API)
