# PASA-BUY design

A working app used on phones in Trento, often outdoors, so it is light, plain and high contrast. The layout follows Grab and foodpanda (coloured header with the address, white cards over it, bottom navigation, sheets that rise from the bottom). Do not copy their logos, pictures or wording. Never add a menu, catalog, cart or prices.

## Colour

Tokens are at the top of `src/style.css`. Use them; do not write new hex values in components (Leaflet lines in `src/Map.jsx` are the exception).

| Token | Use |
|---|---|
| `--red` `#c8102e` | Header, main button, links, current selection, delivery pin, route |
| `--red-dark`, `--red-tint` | Hover; selected background |
| `--ink`, `--muted` | Text, secondary text, store pin (`--ink`) |
| `--page`, `--soft`, `--line`, `--field` | Page, quiet panels, dividers, control borders |
| `--ok`, `--ok-tint` | Agreed, bought, delivered |
| `--warn`, `--warn-tint` | Errors and anything needing attention |

Red is the brand, so errors are amber and never red. The rider's live position is blue on every map.

## Type and shape

- Plus Jakarta Sans only. Fixed sizes: 26 (22 on phones), 19, 16, 15 body, 13 small, and 42 for a rider's main amount. Inputs are 16px so phones do not zoom.
- Radius: 8 for controls, 12 for cards, 14 for dialogs.
- Shadows only on the cards that overlap the header, dialogs and map buttons.

## Parts

- `.primary`: one main action per card. `.soft`: every other button. `.link`: small text actions.
- `.trip`: the store and delivery rows. `Steps`: the four stages of a request.
- `.bottomNav`: customer navigation at 735px and below, and the rider's at every width. The admin menu is a side list from 1000px and a scrolling row below that.
- `.alertToast`: one new alert at the top, also above dialogs. `.unread`: count of unread messages.
- `MapView` has Expand map on every map. The large map closes with Close map, Done, or Escape, and keeps the pin. Map attribution must stay visible. For riders it follows their position until they drag it; Follow me starts it again.
- `.attention`: the admin's warnings, grouped by problem. Each group says what is wrong and what to do; each booking has Open, which goes straight to it. Three show at first. Wording is in `shared/attention.js`; write waiting times with `waitText`.
- `.turn`: the next turn above the rider's map, white on `--ink` so it reads outdoors.
- Rider screens (`src/Rider.jsx`): one step on each screen. `.riderAction` holds the main button, fixed at the bottom: `--red-dark`, 60px high, 19px text. Other controls are at least 48px, and `--muted` is darker, because riders work in sunlight. `.riderAmount` (42px) is for the one main amount on a screen.
- A new request never replaces the rider's screen by itself: the rider taps See request. The menu (`.riderNav`) is hidden while a request or trip is open.
- Admin screens (`src/Operations.jsx`): five menu items, at the bottom below 1000px and at the side above. `.choices` is the row of buttons for filters and tools; the chosen one is black.
- Bookings are rows (`BookingRow`), and one booking opens at a time: beside the list on computers, as its own screen below 1000px. The decision comes first.
- On Home only the first needs-action button is red. Amber means "needs action" and nothing else.
- Controls are at least 44px tall for touch. Nothing may scroll sideways at 320px.
- Motion: dialogs slide in, and only when reduced motion is not requested.
