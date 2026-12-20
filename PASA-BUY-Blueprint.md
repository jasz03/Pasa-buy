# PASA-BUY | Product and technical blueprint

**Trento Poblacion · Philippines · Review draft · 20 December 2026**  
Planning only. Architecture, operating policies and milestones await review. No implementation is authorized by this document.

[Ordering](#1-ordering-from-a-food-list) · [Rates](#2-delivery-pricing) · [Operations](#3-people-and-operations) · [Architecture](#4-technical-design) · [Data](#5-relational-design) · [API](#6-api-contract-outline) · [Controls](#7-security-and-reliability) · [Costs](#8-costs-and-commercial-viability) · [Roadmap](#9-roadmap-and-release-decisions)

## Decision brief

**Let customers describe a meal once.** Turn each line into an editable request. Show which nearby kitchens can actually fill the list, what would be left out, and the full amount due. Only the customer converts matches into an order. Keep every unpurchased line available.

The biggest commercial risk is **low coverage of mixed lists**. Pizza, fried chicken and coffee may each be available in town while no single kitchen has all three. A fast search that quietly drops one of them would undermine the reason to use PASA-BUY. Test coverage against actual branch menus before paying for a dispatch platform.

| Decision | Status |
|---|---|
| Product-first entry, comparison, unified list, location, transparent total and cash on delivery (COD) | Required by the brief |
| Trento Poblacion base, PHP, 28 destination tariffs and six extra amounts | Supplied by the operator. The tables below reproduce the schedule once |
| One branch per confirmed order, one rider and one destination | Recommended for the pilot. **Confirmed** — one active COD order per customer. Remaining items wait until completion |
| Participating branches in the approved base pickup area, platform-dispatched riders, limited operating windows | Planning assumptions. A pickup outside the base requires its own tariff decision |
| Launch coverage | Load all rates for validation. Activate each area after boundary, safety, travel-time, staffing and payout checks. A listed price alone does not guarantee service |
| Cash at pickup and delivery | **Confirmed** — rider pays the restaurant from personal funds at pickup. At delivery the customer pays the rider the actual itemized food cost plus applicable delivery charges. No second merchant settlement |
| Earnings and risk | Rider compensation, platform share, failed-delivery loss allocation and disputed extras remain open. Food reimbursement is separate from earnings |

### Approaches considered

| Model | Customer experience | Kitchen, delivery and money implications | Decision |
|---|---|---|---|
| One branch per checkout | Compare complete baskets, or buy a stated subset. After completion, start the next checkout | One acceptance, preparation window, fee, handoff, settlement and timeline. Lower coverage | Start here and preserve the list |
| One checkout, independent deliveries | Grouped review shows separate fees, arrival windows and cancellation rights | Each kitchen can reject independently. Each child needs dispatch, payment allocation, refund and tracking. Two riders can cost two full fees | Next experiment if partial matches drive abandonment and customers accept the total |
| One rider, several pickups | One arrival with a consolidated quote | Stagger preparation against pickup sequence. A late kitchen can spoil the first bag. Need detour limits, capacity, compensation, partial failure rules and tracking by stop | Trial only with two nearby kitchens, tested quality limits and a manual dispatcher |

The supplied **₱15 Separate Store/Shop** charge does not establish that a second pickup pays for itself. For an extra stop, compare ₱15 plus any contracted incremental commission with extra rider pay, support time and expected refunds. For independent orders, present each full delivery fee before commitment. Never add the extra-stop charge to two separately priced trips.

## 1. Ordering from a food list

### What the customer sees

Illustrative products, prices, branches and times throughout. The tariff figures are real operator inputs.

```text
Deliver to   Trento ▾                              My list (5)

What would you like to eat?
[ 2 chicken burgers, 3 iced coffees…             ]
[ Paste a list ]                          [ Add item ]

2 × Chicken burger                               Edit
1 × Large pepperoni pizza                        Edit
3 × Iced coffee                                  Edit
1 × Fried chicken bucket                   Choose size
2 × Fries                                        Edit

                 [ Find food for my list ]
```

1. **Start immediately.** Permit guest search. Accept one item or pasted lines, quantities and common units. Show parsed rows, flag uncertain boundaries and let customers correct them. Ask for the delivery area before claiming availability. Request the precise pin later. Never require GPS permission or a restaurant choice to type.
2. **Review matches.** Lead with complete baskets when available. Otherwise say “No kitchen has all 5 items.” Show coverage, missing lines and food subtotal for each subset. Each product shows image or clear placeholder, name, branch and locality, variant, unit and extended price, stock status and estimated prep time. Expand to compare a single line across branches. Clearly label preliminary fees based on the selected area.
3. **Choose deliberately.** Confirm required sizes, options and any alternatives. Changing a branch previews which selections would move, be cleared or stay on the list. Keep a visible count of items being bought and saved. Use an explicit “Order these 3 items” action for a subset. Never substitute, remove or split orders silently.
4. **Confirm delivery.** Sign in or create an account before checkout. Provide a reachable number, recipient, street or landmark, locality and delivery instructions. Offer current position, address lookup, draggable pin and saved places. Show the resolved tariff area, accept manual help for ambiguous addresses, and explain a fee change before continuing.
5. **Review and submit.** Present the chosen kitchen, quantities, destination, ETA range, itemized charges, discounts, payment method, expiry and cancellation policy. Label the final button with the amount due. On network uncertainty, recover the existing order by request ID. Never ask for a second payment while the first outcome is unknown.
6. **Track and return.** Show received, kitchen confirmation, rider secured, cooking, ready, picked up and delivered with timestamps, last update and support. Display a map only when location is fresh. History includes receipts, issue reporting and reorder through a fresh availability and price check. Invite a verified review after completion.

### Worked comparison

Assume the customer picked a six-piece bucket. Kitchen A offers two burgers at ₱90 each, three coffees at ₱50 each and two fries at ₱45 each. Kitchen B has the same requested specifications at ₱95, ₱45 and ₱50 respectively. Both serve the same approved Trento daytime pin.

| Option | Coverage | Food | Day delivery | Due on delivery |
|---|---|---:|---:|---:|
| Kitchen A | Burgers, coffees, fries · 3/5 lines, 7 units | ₱420 | ₱45 | **₱465** |
| Kitchen B | Same 3 lines, 7 units | ₱425 | ₱45 | **₱470** |
| Kitchen C | Pizza and bucket · remaining 2 lines | ₱640 | ₱45 | **₱685** |

Display C separately. Buying A saves the pizza and bucket on the list. While A is active, customers can edit the remaining list and compare products. Show “Finish your current delivery before placing another COD order” with a tracking link. After A is completed, recheck stock and create a fresh quote for C. Under unchanged daytime conditions the two sequential orders cost **₱1,150**, including two ₱45 deliveries. A later night quote for C would bring the combined spend to **₱1,165**. Never automatically submit the saved items.

### Matching and ranking rules

- Treat a requested item as intent, separate from a priced menu variant. Normalize case, punctuation, singulars and local aliases. Retain original text. Parse leading counts separately from pack sizes such as “2 × 6-piece buckets”. Reject zero or negative quantities, flag excessive quantities and ask about ambiguous sizes. Keep distinct modifiers on separate rows.
- Use a curated product vocabulary with local-language aliases from merchants. Retrieve by exact category and alias, then full-text and trigram similarity. Fuzzy hits are suggestions. “Chicken sandwich” can be offered for review when a burger is unavailable. Explicit size, preparation and dietary constraints must survive matching. Never infer allergen safety from a name.
- Filter by approved pickup area and destination pair, service window, branch heartbeat, pause status, menu freshness, available quantity, mandatory options, minimum basket and kitchen capacity. Check expected completion before closing. Show temporarily unavailable suggestions disabled with a reason.
- Group by physical branch. Allocate stock across all lines so two rows cannot claim the same last unit. A line counts only if the full requested quantity and constraints are satisfied. Separate unresolved options from confirmed coverage. Use the lowest compatible configured variant per line as a preview and label any unresolved price “from”.
- Rank by complete coverage first, then number of satisfied lines and match confidence. Within equivalent sets use lowest payable total, then ETA and stable branch ID. Offer explicit price and speed sorts within comparable sets. If no pin is available, label the sort estimated. Never describe an incomplete subset as the cheapest complete order.
- If nothing matches, keep the list, explain closed, unsold, outside area or unclear term, and offer specific edits. Log anonymized miss categories for recruitment and vocabulary updates. Start with explicit rules and human review. Consider semantic retrieval only if offline tests improve recall without increasing wrong variants.

### Interface system

Design for narrow screens and unreliable connections. Use a single prominent entry field, crisp typography, restrained color, generous tap targets and one sticky primary action. Use horizontal space on desktop for a persistent list beside results. Avoid restaurant carousels on entry. Show image thumbnails on demand, skeletons with text fallback, clear retry states and the last successful refresh. Never queue an offline purchase silently.

Provide keyboard operation, visible focus, text labels for states, screen-reader announcements for total changes, high contrast and reduced motion. Provide a non-map address and dispatcher validation path. Test English and locally used item terms with residents. Keep public reviews, personalized feeds and animated maps off the critical ordering path.

## 2. Delivery pricing

**Authoritative inputs** are the operator's Trento Poblacion tariff and scheduling instructions. All business time calculations, schedules, reports, displays and backend decisions use **Asia/Manila**. Persist timezone-aware instants and record the local tariff date, band and configuration version. Ignore device clock, client timezone, submitted totals and user-supplied fee flags.

| No. | Destination from Trento Poblacion | Day (PHP) | Night (PHP) |
|---:|---|---:|---:|
| 1 | Trento | 45 | 60 |
| 2 | Isdaon | 70 | 85 |
| 3 | Algon | 45 | 65 |
| 4 | Algon JJM | 60 | 70 |
| 5 | Crossing Cuevas | 50 | 70 |
| 6 | Centro Cuevas | 60 | 80 |
| 7 | Red Soil | 60 | 80 |
| 8 | Onoman | 70 | 85 |
| 9 | Langkilaan | 105 | 125 |
| 10 | Maitum | 135 | 150 |
| 11 | Salvacion | 125 | 145 |
| 12 | Sta. Maria | 185 | 205 |
| 13 | Sarmiento | 45 | 65 |
| 14 | Kapatungan | 60 | 80 |
| 15 | Libertad | 135 | 150 |
| 16 | Simulao | 160 | 180 |
| 17 | Babadan | 145 | 165 |
| 18 | Bunawan Brook | 195 | 215 |
| 19 | Bunawan | 205 | 220 |
| 20 | Sta. Josefa | 135 | 150 |
| 21 | Timberland | 60 | 80 |
| 22 | Sta. Isabel | 120 | 140 |
| 23 | Aurora | 135 | 155 |
| 24 | Patrocinio | 130 | 150 |
| 25 | Lower / Upper Lucad | 60 | 80 |
| 26 | Sampaguita | 230 | 250 |
| 27 | Veruela | 285 | 305 |
| 28 | Loreto | 465 | 485 |

### Zone resolution and clock

1. Maintain each tariff area as a stable ID, approved aliases and one or more surveyed polygons. Lower and Upper Lucad can have separate polygons referencing their shared rate. Validate barangay names and boundaries with dispatchers. Do not guess boundary coordinates from names. Resolve Algon JJM versus Algon and Bunawan Brook versus Bunawan by approved boundaries, never substring matching.
2. Match the confirmed destination to an enabled, uniquely resolved area. Block and send to dispatch for ambiguous boundaries, low-accuracy pins near edges, unsupported pickup bases or nonserviceable roads. A dispatcher can record a reviewed pin and reason, then request a new quote. Do not silently use the nearest or lowest tariff.
3. Use route distance only for travel time, rider assignment and feasibility. No per-kilometre addition, surge multiplier, minimum-distance override or automatic extra for long routes. Record a zone-level operational closure independently of its tariff.
4. At quote issuance, use server time in Asia/Manila. **Day runs from 06:00 inclusive to 18:00 exclusive. Night runs from 18:00 through midnight to 06:00 exclusive.** Admins can edit both start times without deploying code. Accept distinct local minute values, define day as the circular interval from day start to night start and use the complement for night. Preview boundary examples and all 56 prices before publishing an effective-dated revision. Require authorization, actor, reason, old and new values and a rollback revision.
5. Lock the issued fee for **five minutes**, valid from issue up to but excluding expiry. Display “Day rate · ₱45 · Valid until 6:04 PM PHT” with seconds and date where relevant, plus a server-synchronized countdown. Refreshing the page restores the same expiry. Crossing a cutoff, publishing a tariff or changing a rain flag cannot reprice that quote.
6. At or after expiry, recompute from current server time and current approved inputs. Show any changes and require reconfirmation. Changes to cart, pin, method or other price-relevant customer choices require a replacement quote. A safety closure or failed stock check can block fulfillment. Never charge a revised amount on an old confirmation.
7. On submission, lock the quote and check ownership, versioned basket fingerprint, destination, method, stock, kitchen and dispatch eligibility, non-consumption and validity in the same transaction. Return the existing order on an identical retry, even after expiry. For COD, acquire the customer's single active-order slot in this transaction and consume the quote once. Preserve the original price snapshot. Record any verified purchase difference as a separate, traceable revision. The accepted delivery tariff remains fixed.

| Manila time test | Expected result in Trento |
|---|---|
| New quote at 05:59:59, 06:00:00, 17:59:59, 18:00:00 | ₱60, ₱45, ₱45, ₱60 respectively |
| Issued 17:59:00, submit 18:03:59 or 18:04:00 | First keeps ₱45. Second needs a new ₱60 quote and consent |
| Issued 05:58, submit 06:02 or refresh at 06:03 | First keeps ₱60. New quote at expiry is ₱45 |
| Issued 23:58 | Valid until 00:03 the following local date, still night |
| Two different feasible route lengths to the same area, same band and extras | Same fee |
| Admin schedules 19:00 night start, effective tomorrow | Today unchanged. Tomorrow 18:30 is day. Existing quotes retain their version |

### Six independently configurable charges

Each row has a stable code, enabled switch, amount in centavos, effective version and specific trigger. Authorized pricing admins can enable, disable or change each amount independently in the dashboard. Default amounts below are operator-supplied. A charge being enabled makes it eligible. It does not establish the triggering fact. All eligible charges stack.

| Charge | Default | Required trigger and evidence | Scope and timing |
|---|---:|---|---|
| Rainy Day | ₱15 | Administrator or authorized dispatcher explicitly turns rain on or off. Log actor and timestamp. Default operational flag off | Once per delivery for new quotes while on. Existing quotes remain locked |
| Separate Store/Shop | ₱15 | Count distinct verified restaurant or store pickup locations in this delivery. Subtract one, with a floor of zero. Store the pickup IDs | Multiply by extra locations. One, two and three locations add ₱0, ₱15 and ₱30. Multiple products or repeated stops at the same pickup do not increase it |
| Big Volume | ₱20 | The responsible restaurant, assigned rider or authorized administrator marks extra handling, with a reason. Price alone never qualifies | Once per order. Include if known at quote time. A later verified flag creates an adjustment only if absent |
| Long Waiting Time | ₱15 | Start at recorded rider arrival at that pickup. Rider reports elapsed wait. The restaurant confirms or an administrator approves. Verified elapsed time must be **strictly greater than 30 minutes** | One charge for the delivery, even across repeated intervals or multiple qualifying stops. Post-checkout adjustment only |
| Online Payment Above ₱1,000 | ₱10 | Method is online and food subtotal alone exceeds 100,000 centavos. Exclude delivery, all extras and service fee. COD never qualifies | Once per order, evaluated at quote. Exactly ₱1,000 adds zero. ₱1,000.01 qualifies |
| Remote Areas / Rough Roads | ₱10 | Admin marks an area or a specific subarea. Resolve the confirmed destination against those marks and save matched location IDs | Once per delivery even if several marks overlap. No rider discretion or automatic distance trigger |

### Pricing workflow for review

1. **Resolve.** Authenticate and load the customer's cart, selected branch variants, quantities, options, verified pickup locations, payment method and confirmed destination. Rebuild food prices on the server. Validate current serviceability and assign a draft order and delivery identity for deduplication.
2. **Price.** Read one consistent snapshot of the active rate card, Manila clock, enabled rules, verified handling flags, weather and remote marks. Select the fixed day or night amount. Evaluate every applicable trigger independently. Sum integer centavos. Proposed definition of food subtotal is the sum of configured item prices including modifiers times quantity, before separately itemized promotions. Store promotion allocations separately.
3. **Show.** Delivery charges equal the fixed area rate plus all applicable known extras. For pilot COD show the estimated amount due at delivery, using the listed food subtotal plus delivery charges. Settle against the verified purchase amount. No separate service fee or platform markup is assumed. If promotions are introduced, identify the funding source explicitly. Limit discounts to their eligible components. Display each applied reason, quantity, unit amount and line total. Disclose the possible later handling and waiting charges separately with their conditions. Do not collect a speculative waiting fee.
4. **Lock.** Return opaque quote ID, server time, area, band, inputs summary, breakdown, currency, issue and expiry timestamps, and ETA range. Keep an immutable server record with rule versions and evidence. Repeated reads or retries do not extend the lock. An expired quote requires a fresh computation and customer review.
5. **Commit.** Validate and consume the quote atomically as described above. Copy tariff and all six rule snapshots, including disabled states and amounts, into the order. Persist the applied lines and their reasons. Proposed policy uses those locked rule versions for later events on this order so a subsequent admin edit cannot surprise a customer.
6. **Adjust.** Record a later volume mark or wait report as an event. Validate role, affected order, pickup and timestamps. For waiting, use arrival to actual pickup or verified still-waiting report, excluding time after collection. A rider report alone is pending. Once eligible and confirmed, post one adjustment, preserve the original receipt, recalculate the current amount due and notify the customer with reason, original amount, delta, revised amount, outstanding balance and a dispute channel.
7. **Collect and reconcile.** For COD, the assigned rider pays the restaurant at pickup, records the purchase and collects the verified food total plus applicable delivery charges from the customer at delivery. Show both parties the same current itemization and notice history. For an already-paid online order, the proposed approach is a separate hosted request with explicit authorization. No silent debits. **Open for review** — how to handle handoff, collection and loss allocation when an adjustment is disputed or notice failed. Route these cases to dispatch for a recorded decision. Record waivers and refunds as linked reversals.

**Duplicate prevention.** Use a single assessment identity per scope, charge code and triggering unit, covering both checkout and adjustments. Use a constant unit for one-time charges and a unique additional pickup ID for each extra stop. Pin the first pickup identity when the route is accepted. Aggregate extra stops into one customer-facing row. Enforce unique keys in the database, lock the assessment during approval and use one posting per assessment. Restaurant and rider flags on the same bulky order cannot produce two fees. A retry with another request ID must still respect these constraints.

**Example receipt for the proposed pilot**  
Kitchen A, Trento, COD. Rain is active and an authorized restaurant has already marked the order bulky. The destination has no remote mark.

| Customer display | PHP |
|---|---:|
| Food subtotal | 420 |
| Trento · day | 45 |
| Rainy Day | 15 |
| Big Volume | 20 |
| Service fee | 0 |
| Discount | 0 |
| **Original amount due · issued 5:59 PM, expires 6:04 PM PHT** | **500** |
| Later adjustment · rider waited 31 minutes, restaurant confirmed | +15 |
| **Updated COD amount after notice** | **515** |

The night cutoff adds nothing to an accepted order. If the rider paid the restaurant ₱420 and the customer pays the final ₱515 on delivery, ₱420 restores the rider's outlay and ₱95 constitutes delivery charges before any allocation. A second report at 61 minutes adds zero.

**All-trigger acceptance case for future multi-pickup service.** One order, one delivery, three distinct pickups, ₱1,200 online food subtotal, Loreto at night, rain active, volume marked, remote destination. The quoted delivery component is ₱485 + ₱15 + 2 × ₱15 + ₱20 + ₱10 + ₱10 = **₱570**. The checkout amount is **₱1,770**. After one qualifying confirmed wait, cumulative charges become ₱585 and the revised total is **₱1,785**. If ₱1,770 was paid, the balance is **₱15**. Use this as a pricing fixture only. The pilot has a single pickup.

| Tests required before release | Expected behavior |
|---|---|
| Every area, both bands, minute boundaries and admin revision | All 56 operator amounts match. Unchanged quotes survive the full 300 seconds |
| Toggle or change each extra separately, then combine | Only the selected rule changes on new quotes. Disabled rules add zero. Restore default versions |
| Two products at one location, two locations of the same brand, three different locations | ₱0, ₱15, ₱30 |
| COD ₱2,000, online ₱1,000 with ₱485 delivery, online ₱1,000.01 | Online extra is ₱0, ₱0, ₱10 |
| ₱2,000 without handling flag, two valid flags for same order, overlapping rough-road marks | Volume ₱0 then ₱20 once. Remote ₱10 once |
| Wait 30:00, 30:01 without approval, 30:01 reported and approved, duplicate at 90:00 | ₱0, pending, +₱15, no increase |
| Rain toggled off mid-lock, forged client fee, replay, two simultaneous approvals | Locked rate holds. Client amount ignored. One order and one posting per qualifying assessment |
| Two COD submissions on separate devices with different quotes | Exactly one active COD order. A retry of the winning request returns the same order. The losing cart is preserved |
| Receipt ₱410 against ₱420 expected food, Trento day, no extras | Customer owes ₱455. Preserve the ₱420 estimate and record a ₱10 reduction |
| Receipt would be ₱430 against ₱420 expected, customer declines | No unauthorized purchase or extra collection. Resolve the basket with the customer before the rider pays |
| Same pickup payment submitted twice, customer tenders ₱500 for ₱465 due | One ₱420 rider advance, ₱35 change, ₱465 net collected, ₱45 delivery charges and no merchant payable |

## 3. People and operations

| Role | Pilot permissions and work surface | Limits |
|---|---|---|
| Guest and customer | Search, own list, saved places, checkout, own live status, receipts, cancellation request, issues and private rating | No access to another customer's order, raw rider trail or tariff edits |
| Restaurant owner | Apply, manage approved branches, staff, menu, price, availability, hours, preparation windows and sales summaries | Only owned branches. No customer address book or rider accounts |
| Kitchen staff | Timed order queue, accept or reject with reason, mark cooking and ready, confirm handoff, volume and waits | Assigned branches only. No payouts or charge amounts |
| Rider | Apply, go available, see eligible offers, claim one, record arrival, personal cash purchase, receipt, pickup, collection and change, send GPS, report wait and volume, see own earnings and cash balance | Exact destination only during authorized assignment. Cannot approve own wait or change fees |
| Dispatcher and support | Exception queue, contact participants, verify addresses, reopen assignment, record incidents and apply delegated rain control | Access tied to area or case. No rate publishing, unlogged overrides or self-approved refunds |
| Pricing admin and operations admin | Approve or suspend users, merchants and riders, manage service polygons, remote flags, rates, schedules, extras, operating windows and commissions, approve waits and mark volume | Separate permissions for publishing, approvals and finance. Audit changes |
| Finance | Cash reconciliation, commissions, payout batches, adjustments, refunds and transaction exports | No editing past ledger entries. Separate preparation and release of payouts |

### Operating sequence and exceptions

**Merchant onboarding and menu.** Verify identity, authority, pickup pin, opening hours, settlement terms and ability to package food. Approve each branch separately. Import a template with stable item IDs, names, variants, modifiers, prices, images, stock and prep time. Preview errors and duplicates before atomic publication. Let staff immediately pause an item or the branch. Require an opening stock check. Proposed heartbeat every minute, suspend new orders after five minutes offline. A later point-of-sale integration must supply monotonic revisions and respect emergency manual pauses.

**Before a first COD quote.** Proposed flow has dispatch confirm the contact number by callback during staffed hours before issuing the binding quote. Allow browsing and estimates while pending. An unanswered call leaves the draft intact for retry without holding stock or starting the kitchen timer. Record verification time, contact revision and verifier. Recheck after a number change. Replace callbacks with a verified SMS flow if staffing or conversion suffers.

**Food price changes.** Compare the itemized restaurant bill with the accepted basket before the rider pays. Apply a verified lower price in full. For a higher price, substitution, missing line or quantity change, show the difference and revised total and require explicit customer approval before purchase. No reply means pause and contact dispatch. Keep all previous versions. Reconcile corrections against the actual receipt. No arbitrary rider-entered markup. Never reset the accepted delivery band because of a later purchase time.

**Rider readiness.** Verify identity, eligibility, vehicle, carrying capacity, payout and cash limits. Offer work only to approved available riders with fresh status and sufficient capacity. Show pickup, approximate destination, estimated personal cash required, proposed earnings, expected time and COD exposure before acceptance. Rank by feasible arrival relative to readiness, load, freshness and fair rotation. Let riders decline purchases above their available personal funds and recheck the limit after any change. Allow normal reassignment only before payment. After payment, record custody and responsibility for recovering the advance before any transfer.

**Order state.** Customer places order → pending restaurant → accepted, awaiting rider → confirmed with rider → preparing → ready → purchase verified and paid by rider → picked up → delivered and COD recorded → completed. Branch acceptance reserves a preparation slot. Start cooking only after rider commitment during the pilot. Rider arrival at the branch is recorded separately and can precede readiness. Calculate ETA from acceptance and assignment delay plus the longer of preparation and rider approach, then handoff, travel and a local buffer. Reforecast on delays without repricing.

| Situation | Owner and action |
|---|---|
| No response or rejection | Proposed 90-second kitchen timer. Expire, release reservations and restore list. Explain the reason. No automatic reroute |
| No rider | Offer sequentially for 20 seconds each. Dispatch intervenes after one minute. Cancel before cooking at three minutes without a commitment. Release holds and reverse paid amounts if applicable |
| Late cancellation | Free self-cancel before kitchen acceptance. Later requests go to support for documented cost allocation. No undisclosed cancellation fees |
| Rider drops out, kitchen runs late or food is missing | Notify dispatch and customer. Reassign normally only before rider payment, pause if quality window fails, or record replacement/refund with consent. Log kitchen delays separately from rider waiting |
| Closed road, unreachable customer or loss of signal | Stop unsafe trips. Timestamp contact attempts and escalate to dispatch. Use agreed return or disposal procedure. Keep order unresolved until custody and cash are recorded |
| Completion | Verify handoff by customer code or recorded exception. Record cash tendered, change, net collection and purchase recovery. Issue the detailed receipt, end GPS sharing and release the customer's COD slot on completion. Financial close is separate |

### Rider-funded orders and complete receipts

**One active COD order per customer.** Enforce this across devices using a unique active COD record per customer. Check retries before creating a new record. A pending restaurant decision, pending assignment, pickup or delivery still occupies the slot. A normal delivery releases it only after handoff and recording payment. A rejected, cancelled or expired order releases it on definitive closure. A paid purchase with failed delivery requires documented exception handling before closure. Never release the slot just because the original five-minute quote expired. Preserve remaining list items. A subsequent order always needs a new quote and confirmation.

**At the restaurant.** The rider checks the bill against the approved items, pays the restaurant with personal cash and records the paid amount, pickup location, time and receipt reference. Attach an itemized receipt image or obtain merchant confirmation of the itemized bill when no printed receipt exists. Flag missing evidence or mismatches for review. The server verifies that the approved line amounts reconcile with the purchase. Mark the merchant paid exactly once. Maintain a separate record of the rider's unrecovered personal funds.

**What the customer, rider and authorized support team can see**  
Illustrative completed order. No extra charges apply here.

| Purchase at Kitchen A | Quantity | Actual unit price | Line total |
|---|---:|---:|---:|
| Chicken burger | 2 | ₱90 | ₱180 |
| Iced coffee | 3 | ₱50 | ₱150 |
| Fries | 2 | ₱45 | ₱90 |
| **Actual food cost paid by rider** | | | **₱420** |
| Trento · day delivery | | | ₱45 |
| **Cash due at delivery** | | | **₱465** |
| Cash tendered | | | ₱500 |
| Change returned | | | ₱35 |
| **Net cash collected** | | | **₱465** |

Retain the order and receipt IDs, merchant and pickup branch, delivery area, dates and times in Philippine Time, payment method, item names, chosen sizes, variants, add-ons, quantities, actual unit prices, discounts, line totals and food subtotal. Show the fixed delivery rate, band, every applicable extra with reason and quantity, adjustments, amount due, payment, change, outstanding balance and status. Keep the original quote, change approvals and prior receipts accessible. Provide a downloadable or printable customer copy from history. Never expose another customer's details or internal rider balances.

**Daily close.** Reconcile restaurant receipts and the rider's personal advances against actual COD receipts, refunds and open cases. For each fully collected order, separate recovery of the food advance from delivery charges. Only reconcile the agreed platform share or rider balance, never remit the entire food reimbursement to the platform. Do not create a merchant payable for food already paid at pickup. Record a separate receivable only if a contractual merchant commission applies. Keep future online settlement distinct from COD.

### Settlement decisions and open risks

| Decision | Proposed operating rule | What changes if the assumption fails |
|---|---|---|
| Merchant payment · confirmed | Rider pays the actual food bill with personal cash at pickup. The customer reimburses the rider at delivery | No platform payout to the same merchant for that purchase. Prevent a second reimbursement on retries |
| Customer limit · confirmed | One active COD order. Keep the next basket editable until completion | Enforce in the database even if two checkout screens are open |
| Disputed or uncommunicated charge · open | Record the disputed delta, notification evidence and dispatch case separately. The handoff and collection rule is awaiting review | Decide whether to collect only the undisputed amount and who funds any balance. No default write-off or automatic rider deduction |
| Failed delivery after rider payment · open | Preserve the receipt, cash outlay, contact attempts, custody, return, refund and any verified recovery. Freeze automatic financial close | Decide who reimburses the rider, how much, when and under which evidence rules. A recovered or refunded advance must never be repaid twice |
| Rider earnings and platform share · open | Agree the allocation of the delivery fee and each extra. Show projected earnings separately from food reimbursement before claim | Confirm any commission or platform share, effective time and loss responsibility in writing before live dispatch |

## 4. Technical design

### Recommended deployment

```text
Customer web       Kitchen console       Rider web       Admin console
       └────────────────────── HTTPS / same origin ────────────┘
                                    │
                       Web assets + versioned API
              Identity · Catalogue · Search · Basket · Pricing
                 Orders · Dispatch · Payments · Administration
                     │                        │
            PostgreSQL + PostGIS         Route / map adapter
            orders, ledger, jobs         Hosted checkout later
                     │
             Worker and scheduler ──► Status events, email, alerts
                     │
             Private media storage + public menu derivatives
```

Use one modular backend with explicit module ownership and a separately runnable worker from the same release. A single database transaction can commit an order, reserve stock, consume its quote and publish a durable event. Separate services would add distributed failure modes at the busiest point. A managed backend with direct browser writes speeds up prototypes but complicates control of price, identity and state transitions. Revisit service separation only when measured demand or team ownership requires it.

| Layer | Choice and reason | Alternative or trigger |
|---|---|---|
| Client | React, TypeScript, Vite and a small component library. Responsive progressive web app with role-specific routes. Share price display, form validation, accessible controls and API types | Native rider app when reliable background location or offline capture becomes essential |
| Server | TypeScript on supported Node.js LTS, NestJS with Fastify and validated REST contracts. SQL migrations and typed queries for spatial and transactional work | Django with built-in admin is viable for a Python team. Prefer one language for this staffing assumption |
| Database | Managed PostgreSQL with PostGIS for zones and pins, full-text indexes and pg_trgm for misspellings. [Render extension support](https://render.com/docs/postgresql-extensions) | Dedicated search index only after relevance or load testing shows a gap. Always check stock and price against primary records |
| Jobs and updates | Transactional outbox and PostgreSQL-backed worker. Server-sent events for status, authenticated HTTP for rider updates, polling fallback | Introduce a broker for measured fan-out or database contention. No separate cache cluster initially |
| Maps | Google Maps for pin placement, Geocoding for optional lookup and Routes for feasible-trip ETAs after local testing. Verify road quality with actual riders. [Routes display and storage policies](https://developers.google.com/maps/documentation/routes/policies) | MapLibre with licensed tiles and regional [OSRM](https://project-osrm.org/docs/v5.24.0/api/) can reduce dependence, with operating effort and [attribution obligations](https://www.openstreetmap.org/copyright). Avoid reliance on public [community tiles](https://operations.osmfoundation.org/policies/tiles/) |
| Hosting | Static build served by API, managed worker and database in [Singapore](https://render.com/docs/regions) subject to latency and data-processing review. Object storage for menu photos. Separate staging and production | Move static assets to CDN as traffic rises. Use redundant instances and database failover before promising a higher service level |

### Client, jobs and data flow

- **Client state.** Cache the application shell and public assets only. Persist a guest list locally, merge explicitly on sign-in and resolve conflicting edits with cart revisions. Use server state for price, stock and status. Refresh on reconnect. No offline storage of delivery locations, payment secrets or admin data. Never cache personalized responses publicly.
- **Critical path.** Obtain route feasibility before opening the short database transaction. Use a validated freshness window and recheck closures at submission. If routing fails, show pending dispatch review and retain the basket. Use approved local routing guidance only when dispatch can confirm the trip. Do not estimate fees from road length.
- **Search synchronization.** Update searchable menu data in the publishing transaction. Invalidate derived views through events. Apply version checks to imports, record rejected rows and disable stale menus. Never fetch every possible route on each keystroke. Filter by destination eligibility first and route only shortlisted selections.
- **Reliability.** Write an outbox row alongside each state change. Workers claim jobs with leases, retry transient errors with backoff, deduplicate by event and recipient, and surface exhausted attempts to operations. Order timers use persisted deadlines. Reconnect streams using the last event sequence and fetch a fresh snapshot on gaps. Poll every 15 seconds if streaming fails. Use in-app kitchen alerts with acknowledgment and phone fallback for missed critical notices.
- **GPS.** Collect with permission during active assignments, for example every 15 seconds while moving and less often when stationary. Transmit accuracy, capture time and sequence. Reject stale or implausible updates. Show customers approximate location only on their delivery leg. After 60 seconds without updates show the timestamp and switch to status text. [Browser geolocation](https://www.w3.org/TR/geolocation/) can pause when a page is hidden. Riders must be able to use manual milestones and dispatcher contact.
- **Payments.** COD is first. For online orders, create a pending order from a valid quote, reserve inventory for a bounded payment window and use hosted checkout. Verify provider-authenticated events server-side, reference, merchant account, currency and exact expected amount. A browser redirect cannot mark an order paid. Deduplicate events and reconcile ambiguous results with the provider. Only send paid or authorized orders to the kitchen. Void or refund on rejection, timeout or orphaned late success. Track partial refunds and supplements independently. No automatic conversion to COD.

## 5. Relational design

Logical schema for review. Each entity has a primary ID and timestamps. References below are foreign keys. Use integer PHP centavos, positive integer quantities, rates in basis points, explicit currency, timezone-aware timestamps and revision numbers on mutable records. Keep frozen snapshots on financial and order records. Archive replaced catalogue data without rewriting history.

| Tables | Essential fields and relationships |
|---|---|
| users, credentials, sessions, role_grants | User → many sessions and scoped grants. Unique normalized sign-in identity. Status, verified contact, revocation and role scope |
| addresses, pickup_bases, service_areas, area_shapes, remote_shapes, service_lanes | Customer → saved addresses with pin, accuracy, landmark and instructions. Base × destination → active lane with windows, suitability limits and closure reason. Many shapes per area |
| merchants, branches, branch_members, opening_windows | Merchant → branches → approved pickup location, base, hours, heartbeat, capacity, pause and minimum. Membership links staff to branches |
| products, aliases, menu_items, variants, option_groups, options, inventory, menu_revisions | Canonical product → aliases and branch items → variants, choices and stock. Unique branch and external item key. Versioned price, media, count or availability, reserved quantity and prep time |
| lists, request_lines, selections, carts, cart_lines | User or guest list → original lines and constraints → selected variants, quantities and modifiers. Cart references one branch for pilot. Preserve request link through checkout |
| rate_cards, area_rates, charge_rules, weather_events | Effective interval, base, day start, night start, timezone and author. Unique card × area with day and night centavos. Six code rows per version with amount and enabled status. Timestamped rain changes |
| quotes, quote_lines, quote_evidence | Customer, cart revision, fingerprint, destination, base, band, timestamps, rate version, method and totals. Child lines snapshot food, fees, modifiers, rule details, matched flags and reasons |
| orders, order_items, order_events, reservations | Unique consumed quote, customer, branch, delivery reference, selected address snapshot, totals, status, commission terms and version. Per-order sequence unique. Reservation released exactly once on failure |
| active_cod_orders | Customer ID as unique key, unique order ID, acquired time and lifecycle reason. Acquire and release with order transitions. Preserve completed history in order events |
| purchases, purchase_lines, purchase_approvals | One settled purchase per pickup, order, rider, merchant, receipt reference, evidence, actual paid total, source of funds and paid time. Link each item to its original order line and approval revision. Preserve actual item snapshot, unit price, modifiers, quantity, discount and extended amount |
| rider_advances, cod_collections, order_receipts | One personal outlay per rider-funded purchase. Track recovery, outstanding amount and any authorized exception. Store cash tendered, change, net, collection time and allocation. Versioned receipts include all purchased items and delivery charges. Unique final collection per order, corrections by linked entries |
| riders, deliveries, pickup_stops, assignments, location_samples | Pilot one order ↔ one delivery. Delivery → ordered stops with stable location IDs, arrival and pickup. Assignment history with at most one active rider per delivery and one active trip per pilot rider. Short-lived samples |
| charge_assessments, evidence_events, adjustments | Scope, unit key, code, rule version, actor, evidence, approval status, reason, amount, notice and dispute status. One assessment per scope/code/unit. Immutable postings with reversal references |
| payment_attempts, provider_events, refunds, cash_remittances | Order and optional adjustment reference. Unique provider event ID and transaction reference in their respective tables. Store settlement status and expected vs actual cash |
| commission_terms, journal_entries, journal_lines, payout_batches | Effective merchant terms. Balanced journal lines by account and currency. Unique business-event posting. Batch includes approved payable lines exactly once |
| promotions, redemptions, reviews, cases | Funding party, validity, cap and allocation. Atomic redemption limits. One verified review per order and target. Support case owner, reason, resolution |
| idempotency_keys, outbox, notifications, audit_log | Actor, endpoint, request key and payload fingerprint → saved response. Event sequence, retry state, recipient, delivery proof and audit history |

Index branch availability and product mappings, apply GIN indexes to text and GiST indexes to geometries. Index open orders by branch and time, deliveries by state and lane, customer history by date, actionable jobs by due time and location history by assignment and time. Avoid destructive cascades into audit or money tables. Enforce one active rate revision per base and instant. Reject incomplete schedules and overlapping active revisions.

For grouped checkout, introduce a parent checkout with branch-level children and payment allocations. For a shared ride, link multiple child orders to one delivery and define delivery-level charge ownership exactly once. The Big Volume and online rules are order-scoped, so approve the commercial definition of “order” before exposing a grouped purchase. Keep pilot orders valid without migration of their financial snapshots.

## 6. API contract outline

Use HTTPS JSON under **/api/v1**, documented with OpenAPI. Money fields are integer centavos and currency. Return ISO 8601 timestamps with offset, zone ID, resource revision and request ID. Require authentication except limited public search, registration and authenticated provider callbacks. Apply object-level authorization to streams and queries as well as mutations.

| Surface | Representative operations relative to the API root | Contract |
|---|---|---|
| Identity | POST /registrations, /sessions, /recovery · DELETE /sessions/current · GET /me | Verified contact, scoped role and session. No user-assigned privileges |
| Delivery area | GET /areas · POST /destinations/resolve · GET, POST /me/addresses · PATCH, DELETE /me/addresses/{id} | Pin, typed address and accuracy → resolved area, service status or review request |
| Product search | POST /matches · GET /branches/{id}/items/{item} | Requested lines, constraints and area → coverage, matched options, missing lines, confidence, stock and estimates |
| Shopping | POST /lists · PATCH /lists/{id} · PUT /carts/{id}/lines/{line} · GET /carts/{id} | Versioned edit, selected variants and saved remainder. Reject cross-branch checkout in pilot |
| Quote | POST /quotes · GET /quotes/{id} | Cart revision, address ID, method and optional promotion → authoritative breakdown, expiry and ETA. No customer charge amounts |
| Orders | POST /orders · GET /orders, /orders/{id}, /orders/{id}/events · POST /orders/{id}/cancel, /reviews, /cases | Quote ID and acknowledgment → order ID, state, receipt and tracking. Cursor history. Return 409 ACTIVE_COD_ORDER with a link to the customer's existing order on a second attempt |
| Purchase and approval | POST /orders/{id}/purchase-revisions · POST /purchase-revisions/{id}/decision · POST /deliveries/{id}/stops/{stop}/purchase | Assigned rider or merchant proposes itemized changes. Customer decides. Assigned rider records payment and proof against approved amounts |
| Collection and receipt | POST /orders/{id}/cod-collections · GET /orders/{id}/receipt · GET /riders/me/advances | Record cash tendered and change. Backend validates net payment, allocates recovery once and returns the versioned receipt. Rider sees personal outstanding advances |
| Merchant | POST /merchants, /branches/{id}/menu-imports · PATCH /branches/{id}/variants/{variant} · GET /branches/{id}/orders, /branches/{id}/sales | Approval needed for sales. Preview before publishing. Require current revision |
| Kitchen | POST /orders/{id}/accept, /reject, /prepare, /ready, /volume | Each action is under the order ID. Reasons, prep estimate and expected state |
| Rider | POST /riders, /riders/me/availability · GET /offers, /riders/me/earnings · POST /offers/{id}/claim | Return authorized offers and earnings history. Atomic claim, conflict on losing a race |
| Delivery | POST /deliveries/{id}/locations, /stops/{stop}/arrive, /stops/{stop}/pickup, /deliver, /wait-reports | Delivery-scoped actions, capture time, stop, evidence, proof and COD collection |
| Adjustments | POST /wait-reports/{id}/confirm or /approve, /deliveries/{id}/volume · GET /orders/{id}/adjustments · POST /adjustments/{id}/disputes | Branch confirms or admin approves waits. Assigned rider or authorized admin can flag volume. Return eligibility, reason, notice and revised balance |
| Admin | GET, PATCH /admin/areas/{id}, /admin/charge-rules/{code} · POST /admin/rate-cards, /admin/rate-cards/{id}/publish, /admin/weather | Rate drafts include cutoffs. Validate all areas and extras, restrict flags and publish a new revision |
| Oversight | GET /admin/orders, /admin/reports · POST /admin/approvals, /admin/assignments, /admin/commissions, /admin/promotions, /admin/remittances, /admin/payouts | Typed target, reason, approval rights, report filters and audit entry |
| Payments | POST /orders/{id}/payment-sessions, /webhooks/payments/{provider}, /admin/refunds | Original or adjustment ID only. Provider references, authenticated events and reconciliation |

Use an idempotency key for order creation, quotes, claims, transitions, purchases, approvals, COD collections, payments and adjustments. The same actor, action and key with a different request body yields a conflict. Use expected versions on edits. Return field errors and a stable reason, retry guidance and request ID. Use 401/403 for identity or permissions, 409 for stale state, stock or expired quotes, 422 for invalid options or unsupported destinations, 429 for limits and 503 for unavailable dependencies. Separate display messages from internal diagnostics.

## 7. Security and reliability

| Risk | Control and proof before release |
|---|---|
| Account takeover and privilege escalation | Mature auth library, salted Argon2id passwords, secure HttpOnly SameSite cookies, CSRF protection, session rotation, rate-limited recovery and MFA for privileged roles. Audit grants and revoke suspended sessions. Follow [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) |
| Cross-merchant data exposure | Deny by default. Verify membership, scope and ownership for every ID, export, file and event subscription. Test two customers, two branches and a former rider against each other's records. See [OWASP object authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/) |
| Price or cash manipulation | Compute on server from trusted data. Require evidence and separate approval on waiting. Store immutable, attributable changes. Reconcile each shift. Rate-limit cash exposure and review repeated failed COD attempts |
| Personal data leakage | TLS, private database, encrypted storage and backups, secret rotation, redacted logs, short-lived signed media links and restricted map keys. Validate and re-encode uploads, remove photo metadata and separate onboarding documents from public images |
| Location surveillance | Clear purpose and notices, tightly scoped access, no rider tracking after completion. Proposed raw GPS deletion after 24 hours except documented dispute holds. Define deletion and correction workflows and distinct financial retention with local advisers |
| Lost orders or double charges | Concurrent reservation and replay tests, event-based recovery, balance checks, authenticated callbacks, alert on unprocessed events and unmatched cash. Pause new orders when critical writes cannot be trusted |

Review privacy notices, legitimate processing grounds, data minimization, retention, processor contracts and cross-border handling against the Philippine [Data Privacy Act](https://privacy.gov.ph/DATA-PRIVACY-ACT/) and its [implementing rules](https://privacy.gov.ph/implementing-rules-regulations-data-privacy-act-2012/). Before live trading, obtain local review of merchant and rider terms, food handling, permits, tax and receipt obligations, complaints, fee disclosures and collection authority. Confirm the ₱10 online charge and post-checkout adjustments with counsel and the selected payment provider before enabling affected payment flows. Keep the rule intact in the pricing specification.

### Deployment and scale

- Separate environment credentials, databases and provider keys. Automated checks should cover API contracts, role isolation, tariff fixtures, migrations and customer-to-settlement journeys. Use sanitized fixtures in staging, backwards-compatible database changes, a reversible application release and independently controlled lane activation.
- Start with managed point-in-time recovery, encrypted independent backups and a rehearsal of restoring orders, reconciling money and replaying jobs without duplicate messages or payments. Proposed recovery targets are under 15 minutes of data loss and two hours to resume. Verify capacity before making commitments. On outage stop checkout, dispatch accepted orders from authorized records and reconcile exceptions before reopening.
- Pilot targets at five times observed peak, initially simulate 20 searches/second, two order submissions/second and 100 concurrent rider feeds. Aim for p95 search below 800 ms, quote below 2 seconds including healthy routing, status delivery below 5 seconds on connected devices and 99.5% service availability during trading. Treat these as load-test targets for sizing.
- Monitor per-area search misses, price changes, quote expiry, route timeouts, queue age, stock conflicts, assignment latency, stale GPS, waiting claims, provider spend and cash discrepancies. Alert dispatch for an accepted order without a rider at one minute. Alert engineering on an unprocessed payment or order event over one minute or any duplicate posting.
- Scale by indexing and bounding candidate sets first. Increase API replicas, separate stream fan-out, partition short-lived GPS data and move reporting to a replica as bottlenecks appear. At 100 riders and 15-second updates, plan for about 400 writes per minute. Never use a lagging read replica for stock, quote validity or money decisions.

## 8. Costs and commercial viability

### One order and one month

**Confirmed customer flow.** Kitchen A food ₱420, Trento day ₱45, no extras or discounts. Rider pays the merchant ₱420. Customer pays the rider ₱465 on delivery. The rider recovers ₱420 of personal funds. Only ₱45 remains to allocate between delivery work and the platform.

**Illustrative stress test.** The workbook starts with zero merchant commission and the rider retaining the entire ₱45 delivery fee. The earnings policy remains open. Assume ₱8 variable support and loss cost per completion and ₱60,000 monthly fixed costs including technology. No rider food advance is counted as platform revenue.

| Cash or economic measure | Calculation | PHP |
|---|---|---:|
| Customer pays | 420 + 45 | 465 |
| Restaurant paid at pickup by rider | Actual food amount | 420 |
| Rider recovers personal cash | Food portion of customer payment | 420 |
| Delivery charges available for allocation | 465 less 420 reimbursement | 45 |
| Platform share before costs in this scenario | 45 less 45 retained by rider | 0 |
| Contribution before fixed costs | 0 less 8 variable cost | **−8** |
| Monthly contribution at 1,000 completed orders | 1,000 × (−8) | −8,000 |
| Illustrative monthly result before taxes and build recovery | −8,000 less 60,000 fixed costs | **−68,000** |
| Orders to cover fixed costs | Unreachable while contribution is negative | — |

**Commercial implication.** At 1,000 orders per month the example needs ₱68 per order to cover ₱8 variable costs and ₱60 in fixed costs. Even retaining every peso of a ₱45 fee would fall short before paying the rider. Test actual operating costs and agree an explicit source of platform income. Keep customer food reimbursement at actual cost. A separately contracted merchant commission, a merchant subscription or a negotiated share of delivery fees would each have different effects on partners.

For comparison, a separately invoiced 15% commission on ₱420 would produce ₱63. With ₱65 rider earnings, the platform would need to add ₱20 above the ₱45 delivery charge. Contribution would equal ₱63 less ₱20 and ₱8, or **₱35**, requiring 1,715 monthly orders to cover ₱60,000. This alternative assumes the commission is collectible. The rider still pays the restaurant ₱420 and receives ₱465 from the customer. No merchant agreement or earnings amount is assumed approved.

Measure payout adequacy by actual trip minutes, waiting, return availability and accepted offers for each lane. Do not infer profit from Loreto's ₱485 night charge. Record who receives each extra, especially waiting and rain compensation. Until contracted, exclude extra receipts from the base case. Add gateway fees, platform-funded discounts, failed trips, replacement costs and payment losses when applicable. Use completed deliveries as denominator and allocate failed-attempt costs across them.

### Integration budget

Public list-price examples checked for this draft. Recheck procurement, taxes, regional coverage, limits and actual invoices. USD infrastructure and PHP transactions are shown separately. The prices below are inputs for planning, not vendor commitments.

| Service | Pilot assumption and expected cost | Caveat |
|---|---|---|
| [Render pricing](https://render.com/pricing) and [worker example](https://render.com/articles/production-rails-hosting-guide) | Pro workspace $25 + 2 GB API $25 + small worker $7 + 1 GB database $19 + 10 GB disk at $0.30 = **$79/month** | Single production stack. Validate memory, region, backups, egress and database connections under load |
| [Google Maps Platform](https://developers.google.com/maps/billing-and-pricing/pricing) | Illustrative monthly 3,000 Dynamic Maps loads, 2,000 Geocoding events and 4,000 Compute Routes Essentials calls at 1,000 completions cost **$0** within separate 10,000-event allowances | At 10,000 orders with 30k, 20k and 40k events respectively, first paid tiers give $140 + $50 + $150 = **$340**. Excludes Places, advanced routing and higher SKUs. Track unsuccessful searches too |
| [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | **$0** if within Standard free storage and operation limits. Budget 5 GB of optimized menu assets initially | Restrict private files, monitor reads and keep backup capacity separate |
| [Resend transactional email](https://www.resend.com/pricing?product=transactional) | **$0** up to 3,000 monthly and 100 daily, or **$20/month** for 50,000 | Budget paid service if bursts can exceed daily allowance. Use in-app alerts for urgent actions |
| Staging, independent backups, domain, logs, alerting and spare capacity | **$40–100/month** internal allowance | Obtain actual quotes. SMS excluded. Use verified email plus a manual phone check for first COD in the pilot. If adding SMS, budget messages × contracted Philippine unit rate |
| **Pilot technology subtotal** | **$119–199/month** before SMS, gateway fees and overages | At illustrative ₱60/USD, ₱7,140–₱11,940. Included within the example ₱60,000 fixed budget, never counted twice |

**Online shortlist.** [PayMongo standard rates](https://www.paymongo.com/en/pricing) list GCash at 2.23%, Maya at 1.79%, and local cards at 3.125% + ₱13.39, excluding VAT. At ₱1,770, GCash costs about ₱44.21 including the provider's illustrated 12% VAT on the fee. The ₱10 extra covers only part of that cost. [Maya Checkout](https://www.maya.ph/business/checkout) advertises starting rates of 1% for Maya and 2% for GCash and supports authorization and capture. Verify method-specific capture, settlement, refunds, merchant eligibility, payment links for small adjustments, taxes and marketplace payouts in writing. Prefer a hosted PayMongo pilot if approved for this model. Compare Maya on actual wallet mix and settlement terms before signing. COD has no gateway percentage but requires controls on remittances, change and failed delivery.

### One-time development estimate

Assume two full-time engineers across 16 weeks with fractional product, design, QA and operations engineering. Hours include discovery and pilot stabilization. The rates below are internal budgeting assumptions. Obtain local quotes before committing funds.

| Work | Hours |
|---|---:|
| Product research, UX and field design | 160 |
| Two engineers, 16 weeks × 40 hours each | 1,280 |
| QA, accessibility, devices and field rehearsals | 200 |
| Infrastructure, security review and release support | 80 |
| **Total** | **1,720** |

At a blended ₱700–₱1,300/hour, labor is ₱1,204,000–₱2,236,000. With a 15% contingency, budget **₱1,384,600–₱2,571,400** for the COD pilot. At ₱1,000/hour the midpoint is ₱1,978,000 including contingency. A later hosted payment release adds roughly 120–200 hours or ₱84,000–₱260,000 before contingency. Re-estimate shared pickup after a field trial. These exclude marketing, equipment, partner acquisition, legal work, rider guarantees, working capital, ongoing engineering and operating payroll. Budget support shifts and cash float separately before launch.

## 9. Roadmap and release decisions

Start only after architecture and roadmap review. Week ranges assume partner access and two engineers. Milestones are acceptance decisions, not promised dates.

| Weeks | Owner and scope | Evidence needed to advance |
|---|---|---|
| 1–2 | Product and dispatch · collect 100 genuine lists and menus from 8–12 willing branches, verify tariff shapes and time routes, agree payment and handling terms | Replay requests manually. Record full coverage, missing lines, willingness to split, actual waits, costs and delivery quality. Review findings before substantial build spending |
| 3–4 | Engineering and UX · identity, permissions, branch and rider approvals, catalogue import, zone admin and entry flow | A merchant publishes a menu. A customer can correct quantities and search. A different merchant cannot see private data |
| 5–7 | Search and pricing · matching, cart, pin, area resolution, all six rules, admin cutoffs, quote locks, COD checkout | Operator signs off all 56 tariff fixtures, boundary tests, itemized receipts, tamper resistance, missing-line recovery and single active COD enforcement across devices |
| 8–10 | Fulfillment · kitchen queue, rider dispatch, arrival evidence, receipt matching, rider-funded purchases, waiting approval, volume adjustment, notifications and tracking | Rehearse rejection, rider timeout, duplicate claim, offline phone, adjustment dispute and purchase price changes and successful handoff without duplicate charges |
| 11–12 | Finance and support · personal advance recovery, cash collection and change, optional commissions, earnings, payout approval, reports, feedback and case handling | Reconcile a full simulated shift including cancellation, underpayment, reversal and failed delivery after rider payment, duplicate receipt and damaged order |
| 13–14 | QA and operations · devices, load, security, backup restore, staff training, incident drills | Demonstrate recovery targets and verified lane readiness. No unresolved critical privacy, price, custody or payment defects |
| 15–16 | Pilot lead · capped live hours and volume in approved lanes, daily close and customer interviews | Review first 100 completed deliveries. Extend the pilot if sample or operational readiness is insufficient |

### What ships when

**Pilot** includes all four role interfaces, branch and rider approval, basic staff controls, order history, private ratings, manual menu sync, service-area admin, six pricing rules, auditable exceptions, one active COD order per customer, rider-funded purchase and itemized receipts, foreground GPS and sales, earnings and reconciliation reports. Online and multi-stop triggers are testable in the pricing design even while their customer flows remain unavailable.

**Next release** adds hosted payments and refund automation, vetted public reviews with moderation, funded coupons with redemption limits, richer commission reports and merchant sync integrations. Add native rider tracking only if the foreground workaround cannot meet service needs. Later consider independently dispatched group checkout, then tightly bounded combined pickups. Defer advertising, recommendation feeds, loyalty, speculative AI substitution and city expansion.

### Pilot scorecard and stop conditions

Proposed thresholds for review. Report numerator, denominator and sample size by area, band and list length. Separate single-item lists from multi-item lists.

| Question | Evidence and decision |
|---|---|
| Can people get their meal? | Full exact coverage = eligible multi-line lists one open branch can fill ÷ all eligible multi-line lists, including misses. Target ≥60%. Also measure the share a second branch would rescue. If below target, improve supply and test a clearly priced split before expansion |
| Can customers order faster? | Compare median time and corrections for the same tasks against a restaurant-first test. Aim for 20% faster without increasing wrong-item rate. Track search → match → quote → submit → completed |
| Can partners fulfill reliably? | Target ≥90% of submitted orders accepted, ≥90% of deliveries within displayed window, and ≤5% cancellations after acceptance. Review each failed handoff, food quality issue and contested charge |
| Does each lane pay for itself? | Require positive contribution after actual rider pay, failed trips, discounts and payment costs. Analyze by time band. Suspend expansion of loss-making lanes while terms are reviewed |
| Can the platform be trusted? | Zero duplicate orders, unauthorized extras or unexplained closing cash variances. Pause affected checkout or payout flow on a confirmed material defect and reconcile before reopening |

### Review checklist

1. **Product** — confirm the recommended one-branch pilot. The one-active-COD rule and personal rider advance are confirmed.
2. **Operations** — verify actual base pickup boundaries, approved service polygons, rough-road marks, opening windows and quality limits with local dispatchers. Choose launch lanes using test runs.
3. **Commercial** — agree any platform income, minimum basket, rider earnings and recipient of each extra. Define the approval and reimbursement process for unrecovered rider cash and failed trips before the live pilot.
4. **Pricing** — review price-difference approval, adjustment notices and top-up collection. Handoff and loss allocation for disputed or uncommunicated extras remain explicitly undecided.
5. **Delivery plan** — validate team availability, pilot budget and release gates. Leave framework versions, library choices within the proposed stack, index tuning and component details to engineering after approval.

**Next decision** is approval or revision of this design and roadmap. No product code, environment setup or production pricing changes are part of this review.
