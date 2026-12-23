# PASA-BUY design

A working app used on phones in Trento, often outdoors, so it is light, plain and high contrast. The look is clean white, approved on 23 December 2026 (`docs/DASHBOARD-DESIGN.md`, Redesign). Customers, riders and admins share it: white pages, with lines instead of cards. Do not copy the logos, pictures or wording of Grab, foodpanda or Maxim. Never add a menu, catalog, cart or prices. A photo of the store's menu in one booking is the only exception.

## Colour

Tokens are at the top of `src/style.css`. Use them; do not write new hex values in components (Leaflet lines in `src/Map.jsx` are the exception).

| Token | Use |
|---|---|
| `--red` `#c8102e` | Name in the header, main button, links, current selection, delivery pin, route |
| `--red-dark`, `--red-tint` | Hover; selected background |
| `--ink`, `--muted` | Text, secondary text, store pin (`--ink`) |
| `--soft`, `--line`, `--field` | Quiet panels, dividers, control borders |
| `--ok`, `--ok-tint` | Agreed, bought, delivered |
| `--warn`, `--warn-tint` | Errors and anything needing attention |

Red is the brand, so errors are amber and never red. The rider's live position is blue on every map.

## Type and shape

- Plus Jakarta Sans only. Fixed sizes: 28 for page titles, 19, 16, 15 body, 13 small, and 42 for a rider's main amount. Inputs are 16px so phones do not zoom.
- Radius: 12 for buttons and boxes, 10 for fields, 14 for dialogs, 22 for sheets on phones.
- Shadows only on dialogs, alerts and map buttons.

## Parts

- `.primary`: one main action per card. `.soft`: every other button. `.link`: small text actions.
- `.lines` with `.lineRow`: rows divided by lines, in place of cards. `Steps`: the four stages of a request.
- `.stickyBar`: the main action, always visible at the bottom. On the customer Home it names the next missing step. `--nav` is the height of the menu below it.
- `Modal` with size `screen` fills a phone and has a back arrow; on wider screens it stays a dialog. `useWide()` is true from 961px, where the list sits beside the pins.
- An open booking (`src/Requests.jsx`) is its own screen on phones and hides the header. With a rider position, the map is on top on phones and at the right on computers.
- Every screen has a loading (`.skeleton`), empty (`.emptyState`), error and weak signal state.
- `.bottomNav`: customer menu at 735px and below; above that the links are in the header, and the rider's at every width. The admin menu is a side list from 1000px and a bottom menu below that.
- `.alertToast`: one new alert at the top, also above dialogs. `.unread`: count of unread messages.
- `MapView` has Expand map on every map. The large map closes with Close map, Done, or Escape, and keeps the pin. Map attribution must stay visible. For riders it follows their position until they drag it; Follow me starts it again.
- `.turn`: the next turn over the rider's map, white on `--ink` so it reads outdoors, with the distance at 26px. The map keeps the rider below the middle, so the box never covers the position. `.driveSheet` holds the rest below the map.
- Rider screens (`src/Rider.jsx`): one step on each screen. `.riderAction` holds the main button, fixed at the bottom: `--red-dark`, 62px high, 20px text. An error of that action shows above the button, which then says Try again. Other controls are at least 48px, and `--muted` is darker, because riders work in sunlight. `.riderAmount` (42px) is for the one main amount on a screen.
- `.priceRow` is one item with its price field; the name opens the other fields. `.peso` puts ₱ inside a money field, and `PhotoField` is a file button that says when a photo was chosen.
- `.lines > details` is a folded part between two lines, with + and −. A form inside one opens it when a field is wrong.
- A new request never replaces the rider's screen by itself: the rider taps See request. The menu (`.riderNav`) is hidden while a request or trip is open.
- Admin screens (`src/Operations.jsx`): five menu items. `.stats` is the row of numbers between two lines, two by two on phones. `.tag` is a small status at the end of a row. `.choices` is the row of buttons for filters and tools; the chosen one is black.
- Bookings are rows (`BookingRow`), and one booking opens at a time: beside the list on computers, as its own screen below 1000px. The decision comes first. `.warningActions` holds the buttons that solve a warning, inside the warning. Warning words are in `shared/attention.js`; write waiting times with `waitText`.
- Money (`.remitters`) lists the riders and shows one rider's remittance beside them, or below them on phones.
- `.photoStrip` shows menu photos as small squares; a tap opens one on the whole screen with zoom buttons. A photo that is not sent is an amber row with Retry and Remove. `.pair` is two equal buttons that go below each other when there is no room.
- "Do not buy yet" is the first thing on the rider's screen while the customer's change waits, and the purchase form is hidden.
- When the connection is lost, admins see the time of the numbers on the screen.
- On Home only the first needs-action button is red. Amber means "needs action" and nothing else.
- Controls are at least 44px tall for touch. Nothing may scroll sideways at 320px.
- Motion: dialogs slide in, and only when reduced motion is not requested.
