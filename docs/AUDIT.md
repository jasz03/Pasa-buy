# PASA-BUY audit

**Date:** 23 December 2026. **Version:** commit `8346da3`. **Scope:** audit only; no app code was changed.

## Verdict

**Not ready for real customers today. It can be ready for a small, invited trial after the five fixes below, a permanent address and a test on real phones.**

- The booking flow and the money are the strongest parts. Every calculation matched, and no confirmed action was lost or done twice.
- No test found a way for a stranger to read or change another person's booking.
- The weak parts are around the app: it has no permanent address, it runs on one home computer, and a few simple abuses are not stopped.
- PASA-BUY can compete with Grab, foodpanda and Maxim on one thing: a careful "pabili" service in Trento, where the customer agrees to the exact list first. It cannot match their size, online payment, support staff or guarantees.

| Area | Result | Short reason |
|---|---|---|
| 1. Features | Partly ready | The core pabili service is complete; phone verification and online payment are missing |
| 2. Full booking | Partly ready | All main paths work; two exceptions leave a rider or booking stuck (H4, M1) |
| 3. Money | Partly ready | Calculations are correct; a store at any distance costs the same (H2) |
| 4. Design and ease of use | Partly ready | Good in Chrome at phone and PC sizes; no real phone tested |
| 5. Reliability | Partly ready | Survives crashes and repeats; one computer, and up to a day of data can be lost |
| 6. Security and privacy | Partly ready | Access control is strong; admin lockout and missing privacy rules remain |
| 7. Speed and capacity | Ready for a trial | Fast up to about 1,000 past bookings; slow at 5,000 |
| 8. Hosting and maps | Not ready | No permanent address; the current link is for testing only |

## Check of H1 to H5 on 26 December 2026

Checked against the newer features too: menu photos, the changed list, and steps recorded by an admin.

| Problem | Before this check | Now | Evidence |
|---|---|---|---|
| H1 Admin lockout | Fixed | Fixed | "ten failed sign-ins pause one account for one address only", "one IPv6 network cannot get more tries". The live admin email is still the public default: change it |
| H2 Store distance | Fixed | Fixed | "the store must be near Trento Poblacion": 9.99 km accepted, 10.01 km, Davao and Manila refused |
| H3 Blocked customer returns | Partly fixed: a second account with the same number could still order | Fixed | "blocking a customer stops every account with the same number" |
| H4 Rider's food money | Partly fixed: an admin could cancel after the rider answered "already paid" | Fixed | "a change of an agreed list waits until the rider says if the food is paid" |
| H5 Privacy | Fixed | Fixed | "90 days after a booking the personal details are gone everywhere", which includes the changed list, photos and typed reasons |

**Known limit:** the hidden old menu orders (M5) do not follow H2 and H4. No screen leads there, but a person with technical skill can still send one.

## Top five fixes

1. **Permanent HTTPS address and automatic start** (C1, H6). Without it there is no service.
2. **Stop anyone from locking out the admin** (H1).
3. **Limit how far the store may be** (H2). The owner must choose the limit.
4. **Protect a rider who already paid when a booking is cancelled** (H4).
5. **Stop blocked customers from returning with the same phone number** (H3).

Also needed before the first real customer: a short privacy notice (H5) and the phone tests in `docs/GO-LIVE.md`.

## What was tested, and what was not

| Tested here | Not tested |
|---|---|
| 87 automated tests, all passed | Real Android phone or iPhone |
| All 13 browser checks in Chrome, all passed | Riding on real roads, real GPS, battery use, sunlight, one-handed use |
| 33 booking and money checks, 14 security checks, 14 crash and restore checks, written for this audit | Alerts arriving on a locked phone |
| 60 random bookings compared with a separate calculation | Voice directions outdoors |
| 21 screens measured for size, contrast and labels | Screen reader used by a real person |
| Load test on the owner's computer (Core i5-12400, 16 GB) | Load through the internet, or from many real phones |
| Slow data simulated in Chrome | Real mobile data in Trento |
| One real address and one real route from Geoapify | A real power cut, a full disk, a Windows restart, the automatic start task |
| Restore of an encrypted backup of test data | Restore of the live backup, or from OneDrive |
| Public pages of the other services | Their apps; no account was made and no order was placed |

All tests used temporary databases with invented people. The live database was not opened.

**Order of trust:** results in this report come from tests unless marked *code* (read in the code only), *docs* or *estimate*.

---

## 1. Features: Partly ready

Sources were read on 23 December 2026. "Not confirmed" means no public page I could open says it. It does not mean the service lacks it. foodpanda blocked my reader, so its column uses search results.

| Feature | PASA-BUY | Grab | foodpanda | Maxim |
|---|---|---|---|---|
| Buy anything from a chosen store | Yes | Yes, "Pabili" [1] | Not confirmed for free lists | Yes, "Pabili" [2] |
| Customer agrees to the final list and highest price first | **Yes, required** | Not confirmed | Not confirmed | Not confirmed |
| Available in Trento | **Yes, 18 of 28 areas** | Pabili page lists other cities only [1] | Not confirmed | Trento is not in its city list [3]; Butuan is |
| Limit on item cost | ₱1,000, can be changed | ₱2,000 [1] | Not confirmed | Not confirmed |
| Live rider position | Yes, while the rider's screen is on | Yes [1] | Order tracking [4] | Not confirmed |
| Chat and call | Yes; real numbers are shown | Yes [1] | Support chat [5] | Not confirmed |
| Cash on delivery | Yes | Yes [1] | Yes [6] | Not confirmed |
| Card or e-wallet | **No** | Yes [1] | Yes [6] | Bank card [7] |
| Phone number checked at sign-up | **No** | Not confirmed | Not confirmed | Not confirmed |
| Booking for later | No | Not for Pabili [1] | Not confirmed | Not confirmed |
| Report a problem, answered by a person | Yes, one admin | Hotline [1] | Help Centre [5] | Not confirmed |
| Rating of the rider | No | Not confirmed | Not confirmed | Not confirmed |
| App in the app stores | No, a web app | Yes | Yes | Yes |

**A closer competitor:** [Eatagaylo](https://app.eatagaylo.com/) already offers food and pabili in 19 areas, including San Francisco, Prosperidad and Bislig. It takes cash, GCash, QR Ph and cards. Its site does not list Trento. It is a more likely rival than Grab or foodpanda.

The Grab page is from 2020 and the main Maxim article is a sponsored one from 2023, so details may have changed.

## 2. Full booking: Partly ready

| Case | Result |
|---|---|
| Request, accept, list, approve, buy, deliver, remit | Works |
| Customer sends the list back; an old list is approved late | Works; the old list is refused |
| Rider tries to buy before approval, or above the agreed price | Refused |
| Missing item | Shown to the customer before approval |
| Rider rejects, or cannot reach the customer | Works; the booking opens for others |
| Nobody online, nobody accepts | Customer and admin are told |
| Customer cancels before acceptance, and asks after it | Works |
| Cancel after the food is bought | Refused for everybody |
| **Cancel after the rider paid, but before it was recorded** | **Rider cannot record the food (H4)** |
| Rider change before and after purchase | Works; the old rider loses access, and the repayment must be confirmed |
| Customer refuses the food | Works; the rider is repaid after the admin has the food |
| Remittance: exact, short with a note, same booking twice | Works; the second time is refused |
| **Rider's phone dies after buying** | **Admin cannot finish the booking (M1)** |

## 3. Money: Partly ready

- Your example gave the exact result: ₱465 collected, ₱33.75 kept, ₱11.25 remitted.
- 60 random bookings with shares of 7, 17, 25 and 33%, rain, big volume and extra shops: 0 differences in fee, food, share, change, rider balance or revenue.
- Half centavos are rounded the same way every time, and rider pay plus platform share always equals the fee.
- A quote worked at 299 seconds and was refused at 301.
- Old bookings kept their fee when the settings changed.
- **Weak point:** the fee ignores where the store is (H2). The fee by road distance is still waiting for your rates.

## 4. Design and ease of use: Partly ready

- 21 screens were measured at 320, 390 and 1300 px, for all three roles.
- Contrast: no text below the normal accessibility limit. Every control had a name. Keyboard focus was always visible on the login screen.
- No sideways scrolling at 320 px and wider. Only the checkboxes in Settings are smaller than 44 px.
- The customer sees one clear next step on each screen, and the rider one main button.
- **Weak points:** no real person or phone was tested, and customers still see the text "Trento Poblacion pilot" although 18 areas work (L5).

## 5. Reliability: Partly ready

| Test | Result |
|---|---|
| Tap Send 20 times at once | One booking |
| 8 riders accept at the same moment | One wins, seven get a clear refusal |
| Repeat one chat message 20 times, one delivery and one remittance 10 times each | Counted once |
| Server killed 3 times while saving 160 messages | 0 confirmed messages lost; file undamaged |
| Restart | Ready in 0.4 seconds; people stay signed in |
| Lost reply, slow reply, kept draft | Passed in the browser check |
| Encrypted backup restored on a new server | Money identical; wrong key refused |
| Booking made after the backup | **Lost**, as expected: backups are made once a day |
| Damaged database file | Server refuses to start; a backup must be restored by hand |
| Second server started by mistake | Refuses to start; the first one continues |

## 6. Security and privacy: Partly ready

**Held up:** another customer, another rider and a visitor tried 19 actions and 5 kinds of private data on a booking; all were refused. Admin pages were closed to everybody else. A rider sees no name, phone, address, notes or pin before accepting. Typed code is shown as plain text. Requests from another website, wrong files and very large uploads were refused. `npm audit` found 0 known problems. The map key is not in Git or in the built app.

**Weak:** admin lockout (H1), blocked customers who return (H3), no privacy rules (H5), and open services that can be used up (M3, M4).

## 7. Speed and capacity: Ready for a trial

Measured on your computer, with the test program on the same computer.

| Past bookings | Admin list | Size before and after compression | 50 requests a second: 95% answered within |
|---|---|---|---|
| 300 | 16 ms | 0.6 MB / 0.04 MB | not measured |
| 1,000 | 50 ms | 2.0 MB / 0.11 MB | 0.09 s with admins, 0.02 s without |
| 5,000 | 230 ms | 10 MB / 0.5 MB | **3.3 s** |
| 20,000 | 966 ms | 41 MB / 2.2 MB | **25 s** |

- The highest rate with 1,000 past bookings was about 135 requests a second. Above that, the server falls behind.
- 30 riders finished 30 whole bookings at the same time in 0.7 seconds.
- **Estimate:** 10 riders, 30 customers with a booking and 100 people looking make about 10 requests a second. That is far below the limit. The history is the limit, not the number of people: at 20 bookings a day, 5,000 is reached in about 8 months.
- Real bookings compress less than the copies used here, so real downloads will be larger.
- Memory reached about 700 MB in the 20,000 test.
- First visit in Chrome: 1.5 s on fast 3G, 4.4 s on slow 3G, 14 s on 2G. Later visits: 0.4, 1.3 and 2.2 s. The app downloads about 170 KB, without map pictures.

## 8. Hosting and maps: Not ready

| What fails | What happens |
|---|---|
| No permanent address | Customers cannot use the app. The temporary link works (0.5 s) but Cloudflare offers it for testing only, without guaranteed uptime, and the address changes on each start [8] |
| Power or internet at your home | The whole service stops. An installed app can show your support contact, if you saved one. After a power cut someone must turn on the computer and sign in to Windows (*docs*) |
| Geoapify daily limit (3,000 free) | The app stops at 2,000 addresses and 2,900 in total. Customers type the address; riders use Google Maps. Nothing is charged |
| Geoapify is slow or down | A clear message after 8 seconds |
| Free map pictures from OpenStreetMap | No guarantee, and access can be withdrawn at any time, also for businesses [9]. Without pictures it is hard to place a pin |
| Commercial use of Geoapify's free plan | Allowed with credit shown [10] |

---

## Problems

**Critical:** no service is possible. **High:** fix before the trial. **Medium:** fix during the trial. **Low:** fix when convenient.

### Critical

**C1. There is no permanent address.**
- *Reproduce:* no server was running on the live port, and the only public link is the temporary test link.
- *Fix:* choose a domain with a Cloudflare Tunnel, or DuckDNS if your line has its own public address. Then follow `docs/GO-LIVE.md`.

### High

**H1. Anyone can lock the admin out.** *Fixed on 23 December 2026.*
- *Reproduce:* send 10 wrong passwords for `admin@pasabuy.local`. This address is the default, and it is in the public repository. The correct password was then refused for 15 minutes. This can be repeated forever. An admin who is already signed in is not affected.
- *Fix:* count failed tries by email and network address together, slow down instead of blocking, and let the admin email be changed. Add a way to reset the admin password from the computer.

**H2. A store at any distance costs the same.** *Fixed on 23 December 2026 with a limit of 10 km. The fee still ignores the distance inside that limit.*
- *Reproduce:* pin the store in Manila or Davao City and deliver to Trento. The fee was ₱45 both times.
- *Fix:* refuse a store pin farther than a set distance. **You must choose the distance.** Later, use the fee by road distance.

**H3. A blocked customer can return at once.** *Fixed on 23 December 2026 for new accounts, and on 26 December 2026 for accounts that already used the number. A different number still works.*
- *Reproduce:* block a customer, then register with another email and the **same** phone number. The new account got a quote. Four accounts were made with one number.
- *Fix:* refuse a number that belongs to a blocked account, and warn the admin about repeated numbers. This does not stop somebody who uses another number; call new customers during the trial.

**H4. A rider can lose the food money.** *Fixed on 23 December 2026 for cancellations and for moving a booking to another rider. On 26 December 2026 also when the rider already answered "already paid" to a changed list.*
- *Reproduce:* the customer agrees, the rider pays in the store, and the admin approves a cancellation before the rider records the purchase. Recording is then refused, and the app has no record that the rider is owed.
- *Fix:* before a cancellation after agreement, ask the rider "Did you already pay?" and wait for the answer, or make the admin confirm that they called the rider. **You must decide who pays if the food was bought.** Until then, the admin must always call the rider first.

**H5. No privacy notice, time limit or deletion.** *Fixed on 23 December 2026. The notice was not checked by a lawyer.*
- *Reproduce:* the sign-up form has no notice. After 400 simulated days the admin still received the customer's phone, address and pin. There is no way to delete or export an account.
- *Fix:* add a short notice at sign-up, choose how long details and photos are kept, and add deletion by the admin. The Data Privacy Act also applies to small businesses [11]. I did not check the exact legal duties; ask the National Privacy Commission or a lawyer.

**H6. One home computer runs everything.**
- *Reproduce:* a restored backup did not contain the booking made after it. Copies are made once a day and only while the server runs. The newest daily copy on this computer is from 22 December.
- *Fix:* turn on the automatic start, use a small battery backup (UPS) for the computer and router, and make copies every hour. Practise one restore on another computer. Keep the backup key away from this computer.

### Medium

**M1. The admin cannot finish a booking when the rider's phone is dead.** *Fixed on 23 December 2026.*
- *Reproduce:* the rider buys, then the admin tries to record the purchase or delivery. Both were refused. The customer also cannot send a new request.
- *Fix:* let the admin record it for the rider, with a reason and the rider's name in the timeline.

**M2. The app slows down as the history grows.**
- *Reproduce:* see the table in section 7. Each admin screen loads every booking ever made.
- *Fix:* send only active and recent bookings, and load older ones on request. Do this before about 2,000 bookings.

**M3. A visitor can use up the free address lookups.**
- *Reproduce:* 30 lookups in a minute were accepted without signing in. At that speed the 2,000 are gone in about 67 minutes (*estimate*).
- *Fix:* require sign-in, or set a small daily number for each network address.

**M4. One customer can fill the disk with quotes.**
- *Reproduce:* 400 quotes were stored in 1.1 seconds, about 2 KB each. They are never deleted.
- *Fix:* limit quotes to about 10 a minute, and delete unused ones after a day.

**M5. The old menu orders still work behind the screens.**
- *Reproduce:* a direct call to `/api/orders` made an order with ₱8,910 of food, above the ₱1,000 limit. An offline rider saw it. It also ignores a paused service (*code*).
- *Fix:* refuse new old-style orders and keep the old records readable.

**M6. Rider reports alone can block a customer.**
- *Reproduce:* two "refused" reports by one rider blocked the customer without an admin decision. This follows your current rule.
- *Fix:* **you decide:** keep it, or let an admin confirm the second report.

**M7. Weak passwords are accepted, and nobody can change their own.**
- *Reproduce:* `password` was accepted at sign-up. There is no change-password function.
- *Fix:* refuse common passwords and add "Change password" under Account.

**M8. Map pictures depend on a free service without a guarantee.**
- *Fix:* prepare a second source, for example Geoapify map pictures, and count its daily credits first.

**M9. Ten areas have no boundary, and some matches are unconfirmed.**
- *Reproduce:* 18 of 28 areas are mapped. Algon lies inside another area and gets that area's rate (*docs*).
- *Fix:* confirm the list in `docs/DELIVERY-AREAS.md` with local knowledge.

### Low

- **L1.** Visitors can read all rates and the 25% share in `/api/state`. *Fix:* send visitors only what the page shows.
- **L2.** The daily copy on this computer is not encrypted, and it contains addresses and sign-in codes. *Fix:* turn on Windows disk encryption and store only a hash of the codes.
- **L3.** A typing error in a remittance cannot be undone; ₱1,000,000 with a note was accepted. An opposite entry with a note corrects it. *Fix:* ask for confirmation when the amount differs a lot.
- **L4.** The Money screen ticks every open booking; 1,501 boxes were shown at once. *Fix:* show 30 at a time. This matters only when remittances are very late.
- **L5.** Customers see "Trento Poblacion pilot". *Fix:* change the text.
- **L6.** A purchase at ₱0 is accepted. *Fix:* ask for confirmation, because a free item can be real.
- **L7.** A direct call with wrong data gets a technical message, such as "quoteId · Invalid input". *Fix:* use one plain sentence.
- **L8.** At a width of 195 px (a 390 px phone at 200% zoom) the main button is cut off by 16 px. *Fix:* put the fee above the button on very narrow screens.

---

## What it cannot match without paying

| Need | Why free is not enough |
|---|---|
| Phone numbers checked by SMS, and SMS alerts | SMS providers charge for messages |
| Hidden phone numbers for calls | Needs a paid phone service |
| GCash, Maya or card payment inside the app | Payment companies charge a fee |
| Service during a power cut or internet failure at your home | Needs paid hosting, or a second place with power and internet |
| Maps with guaranteed uptime | Geoapify offers this only on paid plans, from $59 a month [10] |
| Your own address name | A domain is paid each year; DuckDNS is the free way if your line allows it |
| Position with the screen off, and a place in the app stores | Needs a real mobile app and store accounts |
| Support day and night, many riders, promotions, insurance | Needs people and money, not code |

None of these is necessary for a small trial with people you know.

## Sources

1. [Grab: GrabExpress Pabili](https://grab.com/ph/blog/grabexpresspabili), 3 April 2020
2. [Philstar: Maxim delivery and pabili](https://philstar.com/lifestyle/on-the-radar/2023/06/15/2273613/whether-delivery-or-pabili-maxims-services-are-cheap-convenient-and-fast), sponsored article, 15 June 2023
3. [Maxim Philippines, city list](https://taximaxim.com/ph/en/)
4. [foodpanda Philippines](https://www.foodpanda.ph/), read through search results
5. [Jollibee help page on foodpanda orders](https://help.jollibee.com.ph/hc/en-ph/articles/15515648622351-I-need-help-with-my-GrabFood-or-foodpanda-order), read through search results
6. [foodpanda guide 2026](https://business.yixingtravel.com/en/guides/foodpanda-philippines-how-to-ph/), third party, read through search results
7. [Daily Tribune: Maxim news](https://tribune.net.ph/topic/maxim), read through search results
8. [Cloudflare: Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
9. [OpenStreetMap: tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
10. [Geoapify pricing](https://www.geoapify.com/pricing)
11. [Respicio: small businesses and the National Privacy Commission](https://www.respicio.ph/commentaries/does-a-small-business-need-to-register-with-the-national-privacy-commission), a lawyer's comment, read through search results
