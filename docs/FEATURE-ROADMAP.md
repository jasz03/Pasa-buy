# PASA-BUY feature roadmap

**Date:** 22 December 2026. **Status:** Stage 1 (R2, R3, R14, R15), Stage 2 (D6, D7, C10, A2, A3, A4), Stage 3 (A6, C4, A7, R5, R7, R13), Stage 4 (R8, R9, R10, R11), Stage 5 (R18, C3, D1, D2, C6) and Stage 6 (C11, A8, C12, A5) were approved and built on 22 December 2026. The other stages wait for the owner's approval. The tables describe the app before these stages.

PASA-BUY stays as it is: customers list what they want and pin the store. No menu, catalog or cart. Business permits and laws are not covered.

## 1. Main findings

The booking flow itself is strong. What is missing is what happens when something goes wrong, and how people find out that something happened.

1. **A refused delivery traps the rider.** After purchase, nobody can cancel, and the rider cannot finish without entering cash that covers the full total. The rider then cannot accept another booking. Tested on a temporary database.
2. **Nobody is alerted.** Riders and customers must keep the app open and look at it. A new request can wait unseen.
3. **There is no confirmed free place to run it for daily use.** This is the biggest launch blocker. See section 3.
4. **The customer cannot call the rider.** Rider accounts have no phone number in the app. Only the rider can call the customer.
5. **A forgotten password locks a person out for good.** Nobody can reset it, and everyone is logged out after 24 hours.
6. **Server errors are not recorded.** If something breaks, there is no trace of why.
7. **Backups are manual and stay on the same computer.** One disk failure loses everything.

## 2. How to read the tables

| Column | Meaning |
|---|---|
| Now | **Has**, **Partly** or **Lacks**, checked in the code |
| Priority | **Launch** = needed before launch. **Soon** = soon after. **Later** = when there is demand |
| Effort | **S** = one screen or rule. **M** = several screens or a database change. **L** = a new subsystem |
| Free | Whether it can be done without paying and without a credit card |

`[n]` links to the source. An asterisk, `[n]*`, means the page could not be opened, or was not opened, and only a search summary was seen: treat it as weaker. Items with no source come from reading the PASA-BUY code or from my own judgement.

## 3. The hosting problem

PASA-BUY needs an address that is on all day, uses HTTPS, and keeps its database. HTTPS is required for GPS. This is what I found for each option:

| Option | Cost | Problem |
|---|---|---|
| Render free | Free | Sleeps after 15 minutes, deletes local files, and Render says not to use it for production [\[1\]][1] |
| Oracle Always Free | Free | Needs a credit or debit card to sign up [\[2\]][2]* |
| Cloudflare Quick Tunnel | Free | Testing only. The address changes each time [\[3\]][3] |
| ngrok free, own computer | Free, no card | 20,000 requests and 1 GB a month [\[4\]][4]. The app now asks the server for news every 7 seconds, so **one open screen would use the whole month's requests in about 39 hours** |
| Tailscale Funnel, own computer | Free plan | The free plan is for non-commercial use only [\[5\]][5] |
| DuckDNS, own computer | Free | Works only if the internet provider allows incoming connections. Many lines share one public address, which blocks it [\[6\]][6]* |
| **Cloudflare named Tunnel, own computer** | **A yearly domain name** | Needs a domain added to Cloudflare [\[7\]][7]. Cloudflare says it sells domains at cost; an old post of theirs gives about US$8 a year for .com [\[8\]][8]*. I could not confirm the current price or whether a card is needed |

**Recommendation:** run it on your own computer. First ask your internet provider whether your line has its own public IP address. If yes, DuckDNS is free. If no, a domain name with a Cloudflare Tunnel is the most practical choice, but it breaks the "free only" rule, so it is your decision.

**Power is a real risk.** The local electric cooperative reported 133 power interruptions in Agusan del Sur from July to December 2025 [\[9\]][9]. If the computer loses power or internet, all of PASA-BUY stops. A battery backup (UPS) for the computer and the router would help, but it costs money.

## 4. Customers

| # | Feature | What it does and the problem it solves | Now | Priority | Effort | Free |
|---|---|---|---|---|---|---|
| C1 | List and pin the store | The customer types a list and pins the store and the address. Grab's Pabili works in a similar way: the rider buys from one store and the customer pays the purchase plus delivery [\[10\]][10] | Has | – | – | Yes |
| C2 | Approve the final list | The customer agrees to exact items and highest prices before purchase. Prevents surprise bills. GrabMart also asks the customer before replacing an item [\[11\]][11] | Has | – | – | Yes |
| C3 | Alerts to the customer's phone | Tells the customer when a rider accepts, a list needs approval, items are bought, the rider is near, or a chat message arrives. Without it the rider waits at the store while the customer does not know. Push can arrive even when the app is closed [\[12\]][12] | Lacks | Launch | M | Yes. iPhones need the app added to the Home Screen first [\[13\]][13] |
| C4 | Call the rider | A call button with the rider's number after acceptance. Chat alone fails when mobile data is weak | Lacks | Launch | S | Yes, normal call rates |
| C5 | Chat | Private text chat between customer, rider and admin | Has | – | – | Yes |
| C6 | Unread chat mark and ready-made replies | Shows new messages and offers one-tap answers such as "I'm outside". Messages are easy to miss now | Lacks | Launch | S | Yes |
| C7 | Photos in chat | The rider shows the shelf or a possible replacement. Faster than describing it | Partly: menu photos from the rider | Soon | M | Yes |
| C8 | Live tracking | Rider on the map with store and delivery pins. It pauses when the rider's screen is off or in Google Maps; a web app cannot avoid that | Has | – | – | Yes |
| C9 | "Arrived" steps and arrival estimate | The rider taps "At the store" and "Outside". Still informs the customer when GPS stops | Partly: status steps, no arrival steps or estimate for the customer | Soon | S | Yes |
| C10 | Request a cancellation after acceptance | The customer can cancel only while no rider has accepted. Afterwards there is no button at all. A request with a reason would go to the admin. Grab blocks cancellation once the order is placed at the shop [\[14\]][14], so the cut-off before purchase matches | Partly | Launch | S | Yes |
| C11 | Report a problem | A button on each booking: wrong item, missing item, wrong amount, rider behaviour, other. The admin answers and closes it. foodpanda offers help per order through its Help Centre [\[15\]][15]* | Lacks | Launch | M | Yes |
| C12 | Contact support | The admin's phone number or Messenger link, shown even when the server is down | Lacks | Launch | S | Yes |
| C13 | Order history | Past requests with list, receipt and chat | Has. The whole history is resent every 7 seconds; see R9 | – | – | Yes |
| C14 | Saved addresses | Home, work or family, each with pin and landmark. Grab reported that a significant share of bookings use a saved place, with fewer wrong picks [\[16\]][16] | Partly: last completed address only | Soon | M | Yes |
| C15 | Reorder | Copies an old list and store into a new request to edit. The rider confirms prices again. I found no official page describing Grab's or foodpanda's version | Lacks | Soon | S | Yes |
| C16 | Saved stores | The customer's own previous store pins only. This is not a store directory | Lacks | Soon | S | Yes |
| C17 | Rate the rider | 1 to 5 stars and a comment after delivery, seen by the admin. Grab averages the last 100 ratings [\[17\]][17] | Lacks | Soon | S | Yes |
| C18 | Edit an open request | Change the list or pin before a rider accepts. Today: cancel and send again. The original must stay recorded | Lacks | Later | M | Yes |
| C19 | Order for later | Choose a time, for example breakfast tomorrow. Needs dependable riders first. Pabili did not allow it [\[10\]][10] | Lacks | Later | M | Yes |
| C20 | Order for someone else | Separate receiver name and number, for example for a parent at home | Partly: a different contact number can be entered | Later | S | Yes |
| C21 | Bisaya and Filipino screens | Clear words for customers who prefer them. The owner decides which language | Lacks | Soon | M | Yes, if the owner checks the wording |
| C22 | Tip the rider | Records a voluntary extra in cash. Grab offers tipping [\[18\]][18]* | Lacks | Later | S | Yes |

## 5. Riders

| # | Feature | What it does and the problem it solves | Now | Priority | Effort | Free |
|---|---|---|---|---|---|---|
| D1 | Go online or offline | Only online riders get alerts. Customers and the admin can see whether anyone is available | Lacks | Launch | S | Yes |
| D2 | Job alerts | Sound and notification for a new request, showing area, store and fee only, never customer details | Lacks | Launch | M, shared with C3 | Yes |
| D3 | Backup job alerts by Telegram | A Telegram bot sends the same short alert, for phones that silence web notifications. Bots are free to use [\[19\]][19] | Lacks | Soon | S | Yes |
| D4 | Accept or reject | Accept, pass, or give the request back with a reason | Has | – | – | Yes |
| D5 | Navigation | Turn-by-turn directions with voice to the store then the customer, plus Google Maps. Works with the real map key; not yet tested on a phone | Has | – | – | Yes |
| D6 | Delivery failed or refused | Ends a booking after purchase when the customer is absent, refuses or cannot pay, with reason and photo. Frees the rider and sends the case to the admin. Grab has said it fully reimburses riders for unclaimed orders [\[14\]][14] | Lacks | Launch | M | Yes. **Who bears the food cost is your decision** |
| D7 | Limit on food cost | A highest food amount per booking, because the rider pays first. Grab capped cash orders at ₱1,000 in 2023 to reduce fraud risk [\[20\]][20], and Pabili at ₱2,000 in 2020 [\[10\]][10] | Lacks | Launch | S | Yes. You set the amount |
| D8 | Earnings | Totals today | Partly: all-time only | Soon | S | Yes |
| D9 | Remittance | Amount due per booking, admin records cash, shortages carry over | Has | – | – | Yes |
| D10 | Remittance reminder or limit | Warns the rider and admin when unremitted cash passes an amount you set | Lacks | Soon | S | Yes |
| D11 | Long waiting charge | Your existing rule: over 30 minutes at the store, rider asks, admin confirms, once. Works only on old menu orders now | Partly | Soon | S | Yes |
| D12 | Emergency button | One tap to call a number you choose and share the location with the admin. Grab gives drivers and passengers this [\[21\]][21] [\[22\]][22] | Lacks | Soon | S | Yes, normal call rates |
| D13 | Report a customer | Fake booking, abuse or no-show. Goes to the same list as C11 | Lacks | Soon | S | Yes |
| D14 | Proof of delivery | Photo or code at handover. Low need while cash is handed over in person | Lacks | Later | S | Yes |
| D15 | Several bookings per trip | More income on busy days, but slower and riskier for customers | Lacks, by design | Later | L | Yes |
| D16 | Tracking with the screen off | Needs a native Android app | Lacks | Later | L | Not confirmed |

## 6. Admin

| # | Feature | What it does and the problem it solves | Now | Priority | Effort | Free |
|---|---|---|---|---|---|---|
| A1 | Live monitoring | All active bookings, status, chat and each rider's position | Has, one booking at a time | – | – | Yes |
| A2 | Unclaimed and stuck booking alarms | Shows how long each booking has been in its step and alerts the admin past a time you set. If every rider passes on a request, nothing warns the admin now | Lacks | Launch | S | Yes |
| A3 | "No rider yet" message to the customer | Tells the customer honestly after a set time, with options to wait or cancel | Lacks | Launch | S | Yes |
| A4 | Reassign a booking | The admin moves it to another rider if a phone dies or there is an accident. Today only the rider can give it back, and never after purchase | Lacks | Launch | M | Yes. After purchase, the first rider's money is your decision |
| A5 | Pause service and opening hours | One switch and daily hours, with a message to customers. foodpanda pauses or restricts service in severe weather [\[23\]][23] | Lacks. A rain charge switch exists | Launch | S | Yes |
| A6 | Rider management | Phone number, suspend, reactivate, reset password. A lost phone or a dismissed rider cannot be blocked now | Partly: add and list only | Launch | M | Yes |
| A7 | Customer management | Search, see past bookings and failed deliveries, block abusers. Grab may suspend accounts that break its rules [\[24\]][24] | Lacks | Launch | M | Yes |
| A8 | Disputes | Problems from C11 and D13 in one list with status, notes and result. Receipt, chat and approvals are already saved as evidence | Lacks | Launch | M, shared with C11 | Yes |
| A9 | Booking timeline | Every action with time and person. Already recorded, but there is no screen | Partly | Soon | S | Yes |
| A10 | Reports | Revenue and CSV export exist. Add per rider, per area, time to accept, cancelled and failed bookings | Partly | Soon | M | Yes |
| A11 | Search and filter bookings | Find one by reference, name, date or status | Lacks | Soon | S | Yes |
| A12 | Map of all riders | One map with all active trips | Lacks | Later | S | Yes |
| A13 | More than one admin | Someone can cover when you are away, and each action shows who did it | Lacks | Soon | S | Yes |
| A14 | Draw the ten missing areas | Isdaon, Algon, Maitum and others have a rate but no boundary ([DELIVERY-AREAS.md](DELIVERY-AREAS.md)). Customers there cannot order or may get another area's rate | Partly: drawing tool exists | Launch, for areas you will serve | S, your work | Yes |
| A15 | Distance-based fee | Already your chosen direction. Waiting for your rates ([DISTANCE-FEE-DECISIONS.md](DISTANCE-FEE-DECISIONS.md)). Area fees work until then | Lacks | Soon | L | Yes, within the free map limit |

## 7. Reliability and security

| # | Feature | What it does and the problem it solves | Now | Priority | Effort | Free |
|---|---|---|---|---|---|---|
| R1 | Always-on HTTPS hosting | See section 3 | Lacks | Launch | M | **Not guaranteed** |
| R2 | Automatic backups | A daily copy, a second copy on another device or drive, and a warning if one fails. Outside copies must be encrypted: they hold names, phones and addresses | Partly: manual | Launch | S | Yes |
| R3 | Error log | Saves server errors with time and booking, without passwords or personal details. The current setup throws them away | Lacks | Launch | S | Yes |
| R4 | "Is it down?" monitor | Messages you when the site stops. UptimeRobot's free plan checks every 5 minutes, needs no card and allows commercial use [\[25\]][25] | Lacks | Launch | S | Yes |
| R5 | Password reset by the admin | The admin confirms the person by calling the registered number, then gives a one-time code that expires. Old sessions end. Follows OWASP advice on single-use, expiring codes [\[26\]][26] | Lacks | Launch | S | Yes |
| R6 | Password reset by email | Self-service. Needs an email sender; personal Gmail is reported to allow about 500 messages a day [\[27\]][27]*. Brevo's current free limit could not be confirmed | Lacks | Later | M | Likely |
| R7 | Stay logged in | Sessions end after 24 hours, possibly during a trip. Use a longer session renewed by use, plus "log out all devices" | Partly | Launch | S | Yes |
| R8 | Keep an unsent request | Saves the list, store and address on the phone. A refresh or a closed tab erases everything now | Lacks | Launch | S | Yes |
| R9 | Use less data | Compress files, send only what changed, and check less often when idle or hidden. The main file is 420 KB and would be about 128 KB compressed. This also makes ngrok's limit last longer | Lacks | Launch | M | Yes |
| R10 | Weak signal handling | A time limit on every request, clear "not sent, tap to retry" messages and safe automatic retries. Grab retries only errors that can succeed, with growing pauses and a maximum [\[28\]][28] | Partly: connection notice and navigation messages | Launch | M | Yes |
| R11 | Duplicate protection | Gives every action a one-time number so a repeated tap counts once. Grab recommends the same idea [\[28\]][28]. Now a second request is blocked, but a repeat after a lost reply shows a confusing error, and a repeated chat message is saved twice | Partly | Launch | S | Yes |
| R12 | Finish steps without signal | Saves "bought" and "delivered" on the rider's phone and sends them later. The browser feature for sending in the background does not work on iPhones [\[29\]][29], so the app must be open | Lacks | Later | L | Yes |
| R13 | Hide customer details after delivery | Riders keep seeing the customer's name, phone, address and pin forever in their history, and can still chat. Hide them after a period you set | Lacks | Launch | S | Yes |
| R14 | Browser security settings | Response headers that limit harmful scripts and stop other sites from embedding the app. None are set now | Lacks | Launch | S | Yes |
| R15 | Login protection | Passwords are strongly hashed, and logins are limited to 20 a minute per connection. Add a limit per account | Partly | Launch | S | Yes |
| R16 | Second login step for admin | A code from an authenticator app. The admin account controls money and personal data | Lacks | Soon | M | Yes |
| R17 | Confirm the customer's phone | Texting a code costs money. Free alternative: the rider's call before buying, which the flow already asks for, then the admin marks the number as confirmed | Partly | Soon | S | Yes, without SMS |
| R18 | Install as an app | Home Screen icon and faster opening. Needed for iPhone alerts [\[13\]][13] | Partly | Launch, with C3 | S | Yes |
| R19 | Real phone and map test | GPS, alerts, weak signal, battery and the real Geoapify key. None have been tested on a phone | Lacks | Launch | S | Yes |
| R20 | Backup map source | The public map server gives no guarantee and may block heavy use; saving maps for offline use is not allowed [\[30\]][30] | Lacks | Later | S | Needs checking |
| R21 | Delete old data | Removes old photos and chats after a period you set | Lacks | Soon | S | Yes |

## 8. Not recommended

| Feature | Why |
|---|---|
| Menu, catalog, cart, store listings, promotions | Against how PASA-BUY works |
| Hidden phone numbers and in-app calls | Grab has them [\[31\]][31], but they need a calling service. Normal calls also work without data |
| Automatic assignment to riders | With few riders, accept or reject is simpler and fairer |
| Online wallet or card payment | Outside the cash model |
| Points, subscriptions, ads | Do not make deliveries more reliable |

## 9. Build order

Each stage is finished, tested and committed before the next one starts.

| Stage | Build | Result |
|---|---|---|
| **1. Protect the data (done)** | R2, R3, R14, R15 | Errors are visible and data survives a broken computer |
| **2. No trapped bookings (done)** | D6, D7, C10, A2, A3, A4 | Every booking can end properly, whatever happens |
| **3. People and accounts (done)** | A6, C4, A7, R5, R7, R13 | Lost phones, forgotten passwords and abuse can be handled |
| **4. Weak signal (done)** | R8, R10, R11, R9 | Nothing is lost or sent twice on a poor connection |
| **5. Alerts (done)** | R18, C3, D1, D2, C6 | People know at once when they are needed |
| **6. Problems and support (done)** | C11, A8, C12, A5 | Customers have somewhere to go, and you can pause service |
| **7. Go live (preparation done, waiting for the owner)** | R1, R4, A14, R19 | A small trial with a few customers and riders, then opening |
| **8. Soon after** | C14, C15, C16, C17, C9, C7, D3, D8, D10 to D13, A9 to A11, A13, A15, C21, R16, R17, R21 | Faster ordering and better control |
| **9. Later** | C18 to C20, C22, D14 to D16, A12, R6, R12, R20 | Only if real use shows the need |

Start checking your internet line for stage 7 now, because the answer may take time. A15 can move earlier if you fill in the rates.

## 10. Your decisions

These are business rules, so I will not guess them. The stage shows when the answer is needed.

**Questions 1 to 5 were answered on 22 December 2026:** (1) PASA-BUY repays the rider and gets the food; (2) ₱1,000; (3) 10 and 30 minutes; (4) the new rider pays the first rider in cash at handover and earns the rider share; (5) until the food is bought, with admin approval and no charge.

**Questions 6 and 7 were answered on 22 December 2026:** (6) blocked automatically after 2; (7) 24 hours. The owner also chose 30 days of sign-in without use (24 hours for admins), and that a rider's active booking must be moved before suspension.

**Stage 5 answers, 22 December 2026:** offline riders cannot see or accept new requests; riders go offline automatically after 12 hours; customers may still send a request when no rider is online, with a notice; the "rider is near" alert is sent at 500 metres.

**Stage 6 answers, 22 December 2026:** (8) the owner types the opening hours and support contact under Service, and the service is open all day until then; problems can be reported until 24 hours after a booking ends; money given back is recorded only and PASA-BUY bears it; only the customer and admins see a report.

**Stage 7 answers, 23 December 2026:** (9) no permanent address yet, prepare only; (10) none of the ten unmapped areas in the trial. See [GO-LIVE.md](GO-LIVE.md).

| # | Question | Stage |
|---|---|---|
| 1 | If the customer refuses or cannot pay after purchase, who bears the food cost, and what happens to the food? | 2 |
| 2 | What is the highest food cost per booking? | 2 |
| 3 | After how many minutes is a booking "unclaimed" or "stuck"? | 2 |
| 4 | If a booking changes riders after purchase, how is the first rider repaid? | 2 |
| 5 | Until when may a customer ask to cancel, and is there a charge? | 2 |
| 6 | How many failed deliveries before a customer is blocked? | 3 |
| 7 | How long may riders see customer details after delivery? | 3 |
| 8 | What are the opening hours and the support number? | 6 |
| 9 | Hosting: is a yearly domain fee acceptable if no free way works? | 7 |
| 10 | Which of the ten unmapped areas will you serve at launch? | 7 |

## 11. Limits of this research

- foodpanda's own help, terms and rider pages blocked automated reading, so foodpanda is covered less than Grab.
- Several Grab pages are from 2019 to 2023 or from other countries. Current rules may differ. They are used as examples, not as rules to copy.
- I found no reliable information on mobile signal in Trento. Test it on the actual roads.
- Free plans change. Check each one again on the day of setup.

## 12. Sources

1. [Render: free services](https://render.com/docs/free)
2. [Oracle: Free Tier FAQ](https://www.oracle.com/cloud/free/faq/) (search summary only)
3. [Cloudflare: Quick Tunnels](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)
4. [ngrok: free plan limits](https://ngrok.com/docs/pricing-limits/free-plan-limits/)
5. [Tailscale: pricing](https://tailscale.com/pricing)
6. [Let's Encrypt community: shared public IP](https://community.letsencrypt.org/t/how-to-get-ssl-behind-a-shared-public-ip/198371) (search summary only; nothing found on Philippine providers)
7. [Cloudflare: Tunnel](https://developers.cloudflare.com/tunnel/)
8. [Cloudflare: Registrar](https://blog.cloudflare.com/cloudflare-registrar/) (search summary only; old price)
9. [Province of Agusan del Sur: ASELCO outages, February 2026](https://agusandelsur.gov.ph/2026/02/03/aselco-admits-133-outages-in-six-months-cites-trees-faulty-grid-dpwh-delays/)
10. [Grab Philippines: GrabExpress Pabili, 2020](https://www.grab.com/ph/blog/grabexpresspabili/)
11. [Grab Philippines: GrabMart, 2020](https://www.grab.com/ph/blog/grabmartph/)
12. [MDN: Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)
13. [WebKit: Web Push on iPhone and iPad, 2023](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
14. [GMA News: GrabFood cancellations and unclaimed orders, 2019](https://www.gmanetwork.com/news/lifestyle/content/698318/grab-reminds-customers-no-cancellations-for-grabfood-orders/story)
15. [foodpanda Philippines: terms](https://www.foodpanda.ph/contents/terms-and-conditions.htm) (page blocked; search summary only)
16. [Grab Engineering: Saved Places, 2019](https://engineering.grab.com/save-your-place-with-grab)
17. [Grab Philippines: driver quality, 2020](https://www.grab.com/ph/blog/driver/driver-quality/)
18. [Manila Bulletin: Grab tipping, 2023](https://mb.com.ph/2023/11/20/grab-philippines-reaffirms-commitment-to-partner-welfare-and-empowerment-celebrates-buwan-ng-tagapaghatid-2023) (search summary only)
19. [Telegram: Bots FAQ](https://core.telegram.org/bots/faq)
20. [Manila Bulletin: Grab ₱1,000 cash order cap, 2023](https://mb.com.ph/2023/2/16/p1000-order-cap-meant-to-protect-delivery-riders-from-scammers-grab-ph-says)
21. [Grab Malaysia: driver safety button, 2019](https://grab.com/my/blog/driver/share-my-location-button)
22. [Grab Singapore: emergency button, 2025](https://www.grab.com/sg/inside-grab/stories/emergency-sos-button-help-support/)
23. [Newsbytes: foodpanda rainy season safety, August 2026](https://newsbytes.ph/2026/08/04/foodpanda-allocates-p20-million-for-rider-safety-rainy-season-support/)
24. [Grab Philippines: customer code of conduct](https://www.grab.com/ph/terms-policies/code-of-conduct-consumer/)
25. [UptimeRobot: pricing](https://uptimerobot.com/pricing/)
26. [OWASP: Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
27. [Nylas: Gmail SMTP limits](https://developer.nylas.com/docs/cookbook/email/gmail-smtp-settings/) (not Google's own page; search summary only)
28. [Grab Engineering: Designing Resilient Systems, part 2, 2019](https://engineering.grab.com/designing-resilient-systems-part-2)
29. [Can I use: Background Sync](https://caniuse.com/background-sync)
30. [OpenStreetMap: tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
31. [Grab Myanmar: free in-app calls, 2019](https://www.grab.com/mm/en/blog/voip/)

[1]: https://render.com/docs/free
[2]: https://www.oracle.com/cloud/free/faq/
[3]: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/
[4]: https://ngrok.com/docs/pricing-limits/free-plan-limits/
[5]: https://tailscale.com/pricing
[6]: https://community.letsencrypt.org/t/how-to-get-ssl-behind-a-shared-public-ip/198371
[7]: https://developers.cloudflare.com/tunnel/
[8]: https://blog.cloudflare.com/cloudflare-registrar/
[9]: https://agusandelsur.gov.ph/2026/02/03/aselco-admits-133-outages-in-six-months-cites-trees-faulty-grid-dpwh-delays/
[10]: https://www.grab.com/ph/blog/grabexpresspabili/
[11]: https://www.grab.com/ph/blog/grabmartph/
[12]: https://developer.mozilla.org/en-US/docs/Web/API/Push_API
[13]: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
[14]: https://www.gmanetwork.com/news/lifestyle/content/698318/grab-reminds-customers-no-cancellations-for-grabfood-orders/story
[15]: https://www.foodpanda.ph/contents/terms-and-conditions.htm
[16]: https://engineering.grab.com/save-your-place-with-grab
[17]: https://www.grab.com/ph/blog/driver/driver-quality/
[18]: https://mb.com.ph/2023/11/20/grab-philippines-reaffirms-commitment-to-partner-welfare-and-empowerment-celebrates-buwan-ng-tagapaghatid-2023
[19]: https://core.telegram.org/bots/faq
[20]: https://mb.com.ph/2023/2/16/p1000-order-cap-meant-to-protect-delivery-riders-from-scammers-grab-ph-says
[21]: https://grab.com/my/blog/driver/share-my-location-button
[22]: https://www.grab.com/sg/inside-grab/stories/emergency-sos-button-help-support/
[23]: https://newsbytes.ph/2026/08/04/foodpanda-allocates-p20-million-for-rider-safety-rainy-season-support/
[24]: https://www.grab.com/ph/terms-policies/code-of-conduct-consumer/
[25]: https://uptimerobot.com/pricing/
[26]: https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html
[27]: https://developer.nylas.com/docs/cookbook/email/gmail-smtp-settings/
[28]: https://engineering.grab.com/designing-resilient-systems-part-2
[29]: https://caniuse.com/background-sync
[30]: https://operations.osmfoundation.org/policies/tiles/
[31]: https://www.grab.com/mm/en/blog/voip/
