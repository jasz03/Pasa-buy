# Distance fee and rider navigation: owner decisions

**Status, 22 December 2026:** not built. The app still charges the fixed area fee. Building starts when the owner has answered the questions below. No value here is a proposal for a rate: blanks are for the owner to fill in.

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
| 12 | If the routing service is down: block new requests, or fall back to something? | |

## B. Services

The app now uses the public OpenStreetMap tile server for the map. No address service is switched on.

Prices and rules were read from the providers' own pages on 22 December 2026. Check them again before paying.

| Option | Covers | Free use | Paid use | Rules that matter |
|---|---|---|---|---|
| **Geoapify** | Map, address, routing | 3,000 credits a day, 5 requests a second. Commercial use is allowed. | From $59 a month for 10,000 credits a day | An address costs 1 credit, a two-point route 1 credit (plus 1 for each 500 km), and 4 map tiles 1 credit. Show "Powered by Geoapify" and the OpenStreetMap credit. |
| **Google Maps Platform** | Map, address, routing | Each month: 10,000 map loads, 10,000 addresses, 10,000 basic routes | Per 1,000: map $7, address $5, basic route $5 | Needs a billing account. Google routes and addresses may not be shown on a non-Google map, so the Leaflet map would have to be replaced. |
| **Public OpenStreetMap services** (Nominatim for addresses, OSRM demo for routes) | Map, address, routing | Free | None | Nominatim: at most 1 request a second for the whole app, no heavy use. No guarantee, and access can be withdrawn at any time. Suitable for a small trial only. |
| **Self-hosted OSRM and Nominatim** | Address, routing | No request fees | Cost of a server and its upkeep | Most work to run. OpenStreetMap credit required. |

Mapbox and openrouteservice were also considered. Their current prices and commercial terms could not be confirmed from their own pages.

**Recommendation:** Geoapify for all three. It allows commercial use on the free plan and works with the existing map. All options except Google rely mainly on OpenStreetMap roads, so check a few real Trento trips against an odometer before setting rates.

Pins are sent to the chosen service. No name, phone number or notes are sent. Mention this in the privacy notice.

### Address auto-fill switch

The form fills in the address only after a service is chosen. `server/geocode.js` works with Nominatim-compatible services. Geoapify needs a small adapter and an API key, which must stay on the server.

For a small trial with the public Nominatim server, first read its [usage policy](https://operations.osmfoundation.org/policies/nominatim/), then start the app with:

```powershell
$env:GEOCODER_URL = 'https://nominatim.openstreetmap.org/reverse'; $env:GEOCODER_USER_AGENT = '<app name and contact of your choice>'; npm.cmd start
```

## C. What a web app cannot do

- **Track the rider with the screen off,** or while the rider is in another app such as Google Maps or a phone call. Location updates pause or stop. The app can ask the phone to keep the screen on, but the phone can refuse, for example on low battery. Reliable background tracking needs a native Android or iPhone app.
- **Read location without HTTPS.** Only `localhost` is exempt.
- **Force location permission.** After a rider refuses, only the rider can change it in the browser settings.
- **Give accurate positions without a good GPS signal,** or load new map areas and routes without internet.
- **Match a native navigation app** for spoken directions, lane guidance or live traffic.

## D. What needs HTTPS or a real phone

Needs HTTPS deployment: "Use my location" on a phone, live rider location, and keeping the screen on.

Needs a real phone: GPS accuracy, permission prompts, weak signal, battery use, screen lock behaviour, dragging pins by touch, and opening Google Maps.

## Sources

[Geoapify pricing](https://www.geoapify.com/pricing/) and [credit costs](https://www.geoapify.com/pricing-details/) · [Google prices](https://developers.google.com/maps/billing-and-pricing/pricing) and [service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) · [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) · [OSRM demo policy](https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy) · [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/) · [Screen Wake Lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API)
