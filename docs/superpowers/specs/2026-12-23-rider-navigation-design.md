# Rider navigation with directions and voice

Status: approved and built on 23 December 2026. The ride test on real phones is still to do.

## Goal

A rider gets turn-by-turn directions with voice inside PASA-BUY: from where they are to the store, then to the customer. Today they see only a route line, distance and time, and must open Google Maps for directions. Opening it pauses the live location.

## Decided by the owner

- Improve the current web app. No Android wrapper and no separate rider app for now.
- Riders keep the phone on a holder with the screen on.
- A short pause in tracking is acceptable when the rider opens another app or the screen turns off.
- Free services only, with no credit card.

## Approaches considered

| Approach | Gains | Costs | Result |
|---|---|---|---|
| Improve the web app | Free, Android and iPhone, no installation, automatic updates | Tracking pauses when the page is hidden or the screen is off | **Chosen** |
| Android wrapper (Capacitor) | Tracking with the screen off | Installing and updating an app, extra voice plugin, some brands stop it, iPhone costs US$99 a year | Reconsider after a real ride test |
| New rider app | Most polished navigation | A second app to build and maintain | Not needed for this goal |

## What the rider sees

```
+--------------------------------------+
|  <-  Turn left                       |
|      in 200 m                        |
|      Then: turn right                |
+--------------------------------------+
|                                      |
|      map, follows the rider          |
|                        [Follow me]   |
+--------------------------------------+
|  1.8 km   About 5 min    [Voice on]  |
|  Open in Google Maps                 |
+--------------------------------------+
```

1. The rider taps **Start navigation**. The voice says the first instruction.
2. The banner shows the next turn, its distance and the turn after it. It also shows on the large map.
3. The voice speaks about 200 m before a turn and again at about 40 m. Each is said once. Turns that are close together are not repeated.
4. The map stays centred on the rider. If the rider drags the map, it stops following until they tap **Follow me**.
5. Leaving the road: the voice says "Finding a new route" and new directions load, using today's rule (two positions off the route, at least 30 seconds between requests).
6. At the store: "You have arrived at the store." After the purchase is recorded, directions to the customer start by themselves.
7. **Voice on / Voice off** is remembered on that phone.

## Rules

- Spoken and shown text never includes the customer's name, phone, address or notes. Speech says only "the store" or "the customer".
- The customer's pin is still sent only after the rider accepts, and the rider is still guided to the store before the purchase is recorded.
- Directions come from the same Geoapify request as the route, so they cost no extra credits. The daily cap, cache and 30-second limit stay.
- If directions are missing, the route line, distance and Google Maps link still work. Never invent a turn.
- **Weak signal:** loaded directions and voice continue without a connection. A new route needs signal, and the screen says so. Map pictures not loaded yet stay blank. Reloading the page without signal loses the route.
- **Weak GPS** (worse than 100 m): the warning shows and turns are not spoken, because the position may be wrong.
- **After a page reload** the browser can block speech until the screen is touched. The voice button then shows "Tap for voice".
- When there is no usable voice on the phone, the banner still works and the button says that voice is unavailable.
- Voice is in English. Geoapify does not offer Filipino or Bisaya directions.

## What changes

| Part | Change |
|---|---|
| `server/geoapify.js` | Ask for `instruction_details` and return `steps`: text, turn type and position on the line. Unknown data is dropped |
| `shared/route.js` | From the distance already travelled: the next step, the distance to it, and whether to speak now |
| `src/Tracking.jsx` | Banner, voice and voice button |
| `src/Map.jsx` | Optional follow mode and Follow me button. Other maps are unchanged |
| `test/locations.test.js`, `qa/navigation.mjs` | Reading steps, turn order, spoken once, weak GPS, reroute, change to the customer, voice off, missing directions |

No new package, database migration, key or cost.

## Not included

- Tracking with the screen off or in another app
- Live traffic, lane guidance or speed limits
- A map that turns with the rider: north stays at the top, because the current map library does not rotate
- Offline maps
- Filipino or Bisaya voice

## Checks

- Tests, build and all browser checks, with test data and a simulated GPS and voice.
- **Owner's ride test,** on Android and iPhone, with someone else watching the phone or the rider stopped: voice loudness, turns spoken in time, battery used per hour, length of tracking pauses, and roads missing from the map.
- If pauses are too long in the ride test, the Android wrapper is discussed again.

## Choices made by the builder, open to correction

The 200 m and 40 m distances, muting speech in weak GPS, the Follow me button, and saying only "the store" or "the customer".
