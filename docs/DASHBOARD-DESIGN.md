# Screen design: customer, rider and admin

**Redesign approved on 23 December 2026: one clean white look for all three roles.** Build order: customer, rider, admin, with a review after each. The plan of the earlier dashboard work follows under "Admin dashboard and rider screens". Where the two differ, the redesign wins.

## Redesign

### Goal

A first-time customer in Trento should find PASA-BUY as clear and trustworthy as the big delivery apps. Booking rules, money, privacy and the database do not change.

### Decisions

| Question | Decision | Not chosen |
|---|---|---|
| How a customer makes a request | One short page. Store, address and list each open their own screen; the fee and the main button stay visible | Guided steps: easier the first time, but more taps on every request |
| Look | B, clean white. Red marks the main action, the current place and the delivery pin | A, red header (too close to the old look); C, map first (uses data on every visit, empty on weak signal) |
| Large map | Only where it helps: rider navigation, customer tracking, pinning | On the customer Home |

### Rules for every role

- White page. Rows are divided by thin lines, not put in boxes. Amber boxes mean "needs attention" and nothing else.
- White header with a red name. One red main action on a screen; every other button is white with a border.
- Corners: 12 for buttons, 10 for fields. Text 28 for titles, 19, 16, 15 and 13; 42 for a rider's main amount.
- Phone tasks open as full screens with a back arrow. Dialogs are for computers and short questions.
- Every screen has a loading, empty, error and weak signal state.

### Customer

![Customer on a phone](redesign-mockups/1-customer-phone.png)

![Customer states](redesign-mockups/2-customer-states.png)

![Customer on a computer](redesign-mockups/3-customer-pc.png)

- The main button names the next missing step: Choose the store, Set your address, Write your list, then Send request.
- The typed list stays the source. The items read from it appear below with − and + buttons. Details of an item open with a tap.
- My requests is a page. A booking in progress opens first, and earlier requests are rows.
- The contact number is on the address screen.
- Both pins with their names are one tap away, so Home needs no map.

Built on 23 December 2026. Differences from the mockups:

- On a computer, the store and the address open in a dialog, not in the right column, so the list being written stays in place.
- "Use my location" is a button with words under the map, not only an icon on it.
- The amount of the items changes with buttons; at 1, the minus button becomes a remove button.
- A deleted or changed item never changes the typed text.

### Rider

![Rider on a phone](redesign-mockups/4-rider-phone.png)

![Rider states](redesign-mockups/5-rider-states.png)

- Steps and wording stay. The main button stays dark red, 62px high, at the bottom.
- While driving, the map fills the top and the next turn is white on black.
- Item notes, number of shops and the big volume charge sit behind a tap or lower on the page.
- On a computer, the rider sees the phone layout in the middle.

Built on 23 December 2026. Differences from the mockups:

- Voice on or off is a button with words under the map, because it also says when voice needs a tap or is unavailable.
- Google Maps, Expand map and Follow me stay on the driving screen. The next turn also shows the turn after it.
- The trip lists show the customer's name and address lower on the page in every step, so the rider can check them without the map.
- The question to turn on alerts is under the earnings on Home, not above the requests.
- On phones narrower than 375px, Call, Chat and Directions have the icon above the word.

### Admin

![Admin on a computer](redesign-mockups/6-admin-pc.png)

![Admin on a phone](redesign-mockups/7-admin-phone.png)

- The five menu items stay. Cards become rows.
- A warning has its actions inside it, such as Call rider and Change rider.
- Money shows the riders at the left and the chosen rider's remittance at the right.

Built on 23 December 2026. Differences from the mockups:

- Cash to remit on Home keeps a Record button, which opens that rider under Money.
- "Booking is not moving" offers the customer's number while the customer has the list, or when the rider has no number.
- On a phone, the status of an open booking is beside its reference, not in the top row.
- "Open" is hidden in the header below 375px. Paused and closed always show.

### What was seen

Public App Store pictures of [Grab](https://apps.apple.com/ph/app/id647268330), [foodpanda](https://apps.apple.com/ph/app/id758103884) and [Maxim](https://apps.apple.com/ph/app/id579985456). Not seen: screens after signing in, their error and weak signal screens, staff tools. The pictures are advertising and may be old. No confirmed 2025 or 2026 redesign of Grab or foodpanda was found. Nothing of their branding, pictures or wording is used.

---

# Admin dashboard and rider screens: earlier design plan

23 December 2026. **Status: approved on 23 December 2026. Part 1 (rider) and part 2 (admin) are built.** Improvements 9 to 12 are not approved.

Differences from the mockups, decided while building:

- A new request shows as a card on Home, and See request opens it. If it opened by itself, the Accept button could appear under a thumb that reaches for the menu.
- Go offline is a button with words, not a switch, so that it is not tapped by accident.
- The trip screens have Call, Chat and Directions. Open in Google Maps is inside Directions.
- Earnings are under the requests on Home, because requests are more urgent.
- Admin rows show the full reference, because the last four characters can repeat on another day.
- On a phone, an open booking keeps the bottom menu and shows call buttons in the page, not a fixed button for one rider.
- Pause asks once, with a message for customers. The question to turn on alerts also stays on Home until alerts are on.

## 1. Summary

PASA-BUY already has most of the functions that matter. The weak point is the layout: everything has the same weight, so the urgent thing is hard to find.

- **Rider today:** one long page. The next button moves around, sometimes far below the fold.
- **Admin today:** 11 tabs. Rider status and unremitted cash are not on the first screen, and every booking is a long open card.

The plan is to reorganize the existing screens, not to add many features:

- **Rider:** one step on each screen, with one large button fixed at the bottom.
- **Admin:** a Home screen that shows what needs action, who is riding and who holds cash, and 5 menu items in place of 11.

## 2. Mockups

Names, stores and amounts are samples. The map is a drawing.

### Admin, computer

![Admin home](dashboard-mockups/admin-home.png)

![Admin bookings](dashboard-mockups/admin-bookings.png)

### Admin, phone

![Admin on a phone](dashboard-mockups/admin-phone.png)

### Rider

![Rider waiting, new request and money](dashboard-mockups/rider-home.png)

![Rider going to the store, buying and collecting cash](dashboard-mockups/rider-trip.png)

## 3. What was seen, and what was not

| Product | Seen | Not seen |
|---|---|---|
| Grab, rider | Current App Store screenshots [\[1\]][1], articles about the 2021 and 2022 redesigns [\[2\]][2] [\[3\]][3], Heat Map page [\[4\]][4] | The app after signing in; the help center (the page did not load) |
| Grab, merchant | Current App Store screenshots [\[5\]][5], portal overview [\[6\]][6], store status guide [\[7\]][7], finance reports [\[8\]][8] | The portal after signing in |
| foodpanda, rider | Current App Store screenshots [\[9\]][9] | Rider help pages (blocked automated reading) |
| foodpanda, merchant | Current App Store screenshots and description [\[10\]][10] | Partner portal after signing in; the Philippine partner sign-up page (blocked) |
| Maxim, driver | Taxsee Driver App Store screenshots and description [\[11\]][11], Philippine driver FAQ [\[12\]][12] | The app after signing in |

- **The internal dashboards that Grab, foodpanda and Maxim staff use to watch riders and bookings are not public.** Merchant tools are the nearest public thing. They are made for a restaurant, not for the person running the service. The PASA-BUY admin design is therefore based on our own booking flow.
- No merchant tool was found for Maxim.
- No videos were watched: they could not be checked here.
- Store screenshots are marketing pictures. The app a rider in the Philippines sees may differ.

## 4. Comparison

| | Grab | foodpanda | Maxim (Taxsee) | PASA-BUY today |
|---|---|---|---|---|
| **Rider home** | Map, Go Online button, online state in words and colour, shortcut row [\[1\]][1] | Map with busy areas, one status line [\[9\]][9] | Map or list of orders with prices [\[11\]][11] | Long page: online card, alerts, requests, money, remittance |
| **New job** | Not shown | Pay first and largest, then the pickup; one wide Accept button at the bottom, small Decline at the top [\[9\]][9] | Price, route and distance; one wide button at the bottom [\[11\]][11] | Fee in small text; Accept and Reject side by side inside a card |
| **During a job** | Map on top; current step, stop, Navigate, Chat and Call in one panel [\[1\]][1]. Grab says the redesign gives more map space and puts one booking on one screen [\[3\]][3] | Not shown | Actions such as call, message and navigator in one sheet [\[11\]][11] | Good navigation, but the original list, prices, forms and chat follow on the same page |
| **Rider money** | Earnings button on the home screen [\[1\]][1] [\[2\]][2] | Not shown | Account is topped up by the driver [\[11\]][11] | All-time totals only |
| **Merchant or admin start** | Sales today, then a grid of tools with counts [\[5\]][5] | Overview with period buttons, then a list of problems with counts [\[10\]][10] | None found | Warnings, then the open tab |
| **Orders** | Now, Upcoming and History tabs; short rows [\[5\]][5] | Short rows with a status label [\[10\]][10] | – | Every active booking is a full card |
| **Menu on phones** | 4 to 5 items at the bottom [\[5\]][5] | 3 items at the bottom [\[10\]][10] | 5 icons without words [\[11\]][11] | Admin: a row of 11 that scrolls sideways. Rider: none |
| **Open or paused** | Status bar above the orders: Normal, Busy or paused [\[7\]][7] | Opening times in the app [\[10\]][10] | – | Under Service only |
| **Colour** | Green marks the brand and "online"; neutral grey elsewhere | Pink brand; the main rider button is black | Teal; one colour for actions | Red brand; amber for warnings |
| **Type** | Large bold amounts, short labels | Very large amount on the job card | Small text, dense list | Small text for important amounts |

### Patterns worth using, in our own design

1. One main action, full width, at the bottom where the thumb is.
2. The amount the rider keeps is the largest text on a new request.
3. Problems are shown as a short list with counts, not mixed into the orders.
4. Bookings are short rows. Details open only when needed.
5. Three to five menu items, always with words.

### Not used

Logos, icons, pictures, wording, brand colours and exact screens of these companies. Also: menus, promotions, ads, ratings charts, heat maps, shifts, incentives, reward levels and automatic assignment. They need a menu, many riders or a large company.

## 5. Features

Effort: S is about one screen part, M is a full screen, L is several parts. Everything below is free and needs no credit card.

### Admin

| Feature | Now | Priority | Effort |
|---|---|---|---|
| Unclaimed, stuck, cancel, failed and problem warnings | Has | – | – |
| Home with counts, riders and cash together | Lacks | High | M |
| Rider status: free, busy (which booking), offline, with a call button | Partly: known by the server, shown only when changing a rider | High | S |
| Unremitted cash for each rider, with the age of the oldest booking | Partly: amounts only, on the Remittance tab | High | S |
| Short booking list with one open booking beside it | Lacks | High | M |
| Filters and search by reference, customer or rider | Lacks | High | S |
| 5 menu items; bottom menu on phones | Lacks | High | S |
| Open or paused shown on every screen | Partly: Service tab | Medium | S |
| Timeline of each booking | Partly: recorded, no screen | Medium | S |
| Reminder when a rider holds cash for too long | Lacks. **You must set the limit** | Medium | S |
| Reports by rider, area and time to accept | Partly: revenue and CSV | Low | M |
| One map with all riders | Lacks | Low | M |

### Rider

| Feature | Now | Priority | Effort |
|---|---|---|---|
| Online switch, job alerts, chat, call | Has | – | – |
| Turn-by-turn directions with voice | Has | – | – |
| One step on each screen with a fixed main button | Lacks | High | M |
| New request card with "You keep" as the largest text | Partly: small text | High | S |
| Money for today, 7 days and all time | Partly: all time | High | S |
| Bottom menu: Home, Money, History, Account | Lacks | High | S |
| Stronger contrast and larger buttons for sunlight | Partly: 44px buttons | High | S |
| Tell the customer "at the store" and "outside" | Lacks | Medium | S |
| Emergency call button | Lacks. **You must choose the number** | Medium | S |
| Report a customer | Lacks | Medium | S |
| Distance to the store before accepting | Lacks | Low | M |

## 6. Ranked improvements

| # | Improvement | Why this position |
|---|---|---|
| 1 | Rider: one step on each screen, main button fixed at the bottom | Used on every booking, on the road, with one hand |
| 2 | Admin Home: needs action, riders, cash to remit | Answers "what must I do now?" without opening a tab |
| 3 | Rider: new request card with the kept amount first | Faster and safer decision to accept |
| 4 | Admin: short booking list, filters, search, one open booking | Stays usable with 50 bookings, not only with 5 |
| 5 | Admin: 11 tabs become 5, bottom menu on phones | Old menu tools stop taking space |
| 6 | Rider: Money screen and bottom menu | Shows what is earned and what must be given to PASA-BUY |
| 7 | Sunlight contrast and sizes | Small change, helps every rider screen |
| 8 | Admin: booking timeline | Settles disagreements quickly; the data is already saved |
| 9 | Reminder for unremitted cash | Needs your limit first |
| 10 | "At the store" and "Outside" messages | Useful when the location pauses |
| 11 | Emergency button, then report a customer | Needs your number first |
| 12 | More reports and one map with all riders | Only when there are more riders |

## 7. Ways to build it

| Option | Result | Cost |
|---|---|---|
| A. New colours and spacing only | Looks cleaner, but urgent things stay hidden and the rider still scrolls | Smallest |
| **B. Rearrange the present screens (recommended)** | Everything in the mockups. The booking rules, forms, navigation and chat stay as they are | Medium |
| C. Rebuild with a ready-made dashboard kit | Similar result, with a larger download on weak signal and a full retest | Largest |

**Option B, in two parts.** Each is finished, tested and committed before the next one.

- **Part 1, rider:** improvements 1, 3, 6 and 7.
- **Part 2, admin:** improvements 2, 4, 5 and 8.

Improvements 9 to 12 are not included. Each one needs its own approval.

## 8. Design rules

### Both

- Keep the red theme, Plus Jakarta Sans and the sizes in [DESIGN.md](../DESIGN.md). Two additions, rider only: 42 for the one main amount on a screen, and 60px for the main button.
- Amber means "needs action" and nothing else. Every status also has words or an icon, never colour alone.
- No new packages.

### Rider

- The main button uses `--red-dark`. White on it has a contrast of 8.2:1; white on the normal red has 5.9:1. W3C's strictest level asks for 7:1 for normal text [\[13\]][13]. This is a reasonable guide for sunlight, but it is not a sunlight test.
- Important text is `--ink` on white (16.8:1). Grey is only for labels.
- Google advises touch areas of at least 48dp on Android [\[14\]][14]. Rider controls become at least 48px and the main button 60px.
- The bottom menu is hidden during a trip, so that the main button has that place. Back returns to Home; Home shows a "Continue trip" card.
- No swipe-to-confirm. Normal buttons are easier with wet hands or gloves and work with screen readers.

| Booking status | Screen | Main button |
|---|---|---|
| None, offline | Waiting | Go online |
| `open` | New request | Accept request |
| `claimed` | Call and list | Send final list |
| `approval` | Waiting for the customer | None. "Waiting for the customer to agree"; Call and Chat stay |
| `confirmed` | Go to the store, then Buy | I am at the store, then Save purchase |
| `purchased` | Go to the customer, then Collect cash | I am at the customer, then Delivered and paid |

- "I am at the store" and "I am at the customer" only open the next screen on the rider's phone. They send no message (that is improvement 10).
- "Can't reach customer", "Item missing or price is higher" and "Could not deliver" stay available under the main content, with the present rules.
- The customer's original list and the agreed list stay one tap away on every trip screen.
- A new request still shows no customer name, phone, address, notes or pin.

### Admin

| New menu | Contains |
|---|---|
| Home | New |
| Bookings | Requests and Reports |
| Money | Remittance and Revenue |
| People | Riders and Customers |
| Settings | Service, Fees, Zones, alerts on this device, and "Old menu orders" (Orders, Menu) |

- Home on a phone starts with the needs-action list; counts follow.
- When nothing needs action, Home says so in one line.
- A backup or server error warning stays at the top of every screen.
- The first needs-action button is red; the others are white.
- On a computer, a booking opens beside the list. On a phone, it opens as its own screen with Back.
- An open booking shows the decision first, then call buttons, then Timeline, List and money, Map and Chat.
- "Cash to remit" is only the platform share the rider still owes, as today. Riders to whom PASA-BUY owes money are shown separately and not subtracted from the total.
- Old menu orders move, but nothing is deleted and their tests stay.

## 9. What changes in the code

- `src/Operations.jsx`: menu, admin Home, rider bottom menu.
- `src/OpsRequests.jsx`: the long card is split into a short row, an admin detail and the rider steps. The present forms are reused.
- `src/Remittance.jsx`, `src/People.jsx`: shown inside Money and People.
- `src/operations.css`, `DESIGN.md`: the rules above.
- `server/app.js`: rider phone numbers in the admin's rider list, and one admin-only address that reads a booking's saved events. No database change, so no migration.
- Browser checks in `qa/` are updated for the new menu, plus checks at 320px, 390px and 1280px width.

**Risk:** the rider and booking screens are the core of the app. All present tests and browser checks must pass after each part. Readability in sunlight and one-handed use can only be confirmed on a real phone outdoors.

## 10. Your decisions

Nothing below is needed for parts 1 and 2.

| Question | For |
|---|---|
| After how many days, or above what amount, is a rider reminded to remit? | Improvement 9 |
| Which number does the emergency button call? | Improvement 11 |

## 11. Sources

All were opened on 23 December 2026. Layout notes come from looking at the public screenshots.

1. [App Store: Grab Driver](https://apps.apple.com/ph/app/grab-driver-app-for-partners/id1257641454)
2. [Grab Philippines: new driver app look, April 2021](https://www.grab.com/ph/blog/driver/may-bagong-bihis-ang-grab-driver-app/)
3. [Grab Malaysia: new job screens, June 2022](https://grab.com/my/blog/driver/new-interface)
4. [Grab Philippines: Heat Map](https://www.grab.com/ph/appfeatures/heat-map/) (undated)
5. [App Store: GrabMerchant](https://apps.apple.com/ph/app/grabmerchant/id1282271764)
6. [GrabMerchant Malaysia: portal overview](https://merchant.grab.com/en-my/grabacademy/default/overview-of-grabmerchant-portal)
7. [GrabMerchant Malaysia: open, busy and pause](https://merchant.grab.com/en-my/grabacademy/default/start-receiving-orders-heres-how)
8. [GrabMerchant Philippines: portal and finance reports](https://merchant.grab.com/en-ph/blog/why-the-grabmerchant-portal-is-your-best-business-partner)
9. [App Store: foodpanda rider](https://apps.apple.com/ph/app/foodpanda-rider/id1592980686)
10. [App Store: foodpanda partner](https://apps.apple.com/ph/app/foodpanda-partner/id6446288842)
11. [App Store: Taxsee Driver, the Maxim driver app](https://apps.apple.com/ph/app/taxsee-driver/id724279766)
12. [Maxim Philippines: driver questions](https://taximaxim.com/ph/en/driver/faq/)
13. [W3C: enhanced contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html)
14. [Google: touch target size](https://support.google.com/accessibility/android/answer/7101858?hl=en)

[1]: https://apps.apple.com/ph/app/grab-driver-app-for-partners/id1257641454
[2]: https://www.grab.com/ph/blog/driver/may-bagong-bihis-ang-grab-driver-app/
[3]: https://grab.com/my/blog/driver/new-interface
[4]: https://www.grab.com/ph/appfeatures/heat-map/
[5]: https://apps.apple.com/ph/app/grabmerchant/id1282271764
[6]: https://merchant.grab.com/en-my/grabacademy/default/overview-of-grabmerchant-portal
[7]: https://merchant.grab.com/en-my/grabacademy/default/start-receiving-orders-heres-how
[8]: https://merchant.grab.com/en-ph/blog/why-the-grabmerchant-portal-is-your-best-business-partner
[9]: https://apps.apple.com/ph/app/foodpanda-rider/id1592980686
[10]: https://apps.apple.com/ph/app/foodpanda-partner/id6446288842
[11]: https://apps.apple.com/ph/app/taxsee-driver/id724279766
[12]: https://taximaxim.com/ph/en/driver/faq/
[13]: https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html
[14]: https://support.google.com/accessibility/android/answer/7101858?hl=en
