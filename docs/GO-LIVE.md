# Going live

**Status, 23 December 2026:** preparation only. The owner has not chosen a permanent address, so PASA-BUY still runs on this computer only. Do not open it to real customers before every box in section 4 is ticked.

## 1. Test on real phones

Follow section D of [DISTANCE-FEE-DECISIONS.md](DISTANCE-FEE-DECISIONS.md). It uses the test server and test data. Use at least one Android phone and one iPhone, on mobile data and not Wi-Fi.

| Check | Android | iPhone |
|---|---|---|
| Register, pin the store and address, see the fee, send a request | ☐ | ☐ |
| Location prompt: allow, and refuse and then pin by hand | ☐ | ☐ |
| Install on the Home Screen, then turn on alerts | ☐ | ☐ |
| Alert arrives with the app closed and the screen locked | ☐ | ☐ |
| Rider: Go online, accept, propose a list, take a receipt photo | ☐ | ☐ |
| Rider: photograph a menu and send it. Customer: zoom with two fingers, change the list | ☐ | ☐ |
| Navigation while riding: position, route, screen stays on, battery use | ☐ | ☐ |
| Directions: voice loud enough, turns spoken in time, no roads missing from the map, length of tracking pauses | ☐ | ☐ |
| Customer sees the rider move, and the "rider is near" alert | ☐ | ☐ |
| Address of a pin is filled in (tests the Geoapify key) | ☐ | ☐ |
| Turn mobile data off while sending, then on: one booking only | ☐ | ☐ |
| Report a problem; the admin answers | ☐ | ☐ |

Ride the usual roads once and write down where there is no signal.

## 2. Start by itself

The script adds one Windows scheduled task for your account. It starts the live server when you sign in and again within a minute if it stops. It is **not** switched on.

```powershell
npm.cmd run build
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1 install
```

Use `status` in place of `install` to check it, and `remove` to undo it. After an update, run `remove`, then the build, then `install`.

- The first start upgrades the live database. A backup is made first only if you run `npm.cmd run backup`, so run it before `install`.
- Windows must be signed in. After a power cut, turn on the computer and sign in.
- Windows must not sleep. Sleep is already off when plugged in and on battery.

## 3. Permanent address (not chosen yet)

| Way | Cost | Needs |
|---|---|---|
| Domain name with a Cloudflare Tunnel | Yearly domain; the tunnel is free | A Cloudflare account and a payment for the domain |
| DuckDNS | Free | Your own public IP address, port forwarding in the router and an HTTPS certificate program |

Ask your internet provider: "Does my line have its own public IP address, or is it shared (CGNAT)?" Only an own address makes DuckDNS possible. Turn off Cloudflare WARP on this computer before checking it yourself, because it hides the real address.

With a domain, follow [Cloudflare's tunnel guide](https://developers.cloudflare.com/tunnel/) and point the public name to `http://localhost:3000`. `TRUST_PROXY=127.0.0.1` must stay in `.env`, or sign-in fails and everyone shares one limit for wrong passwords. People who installed the app or turned on alerts under another address must do it again.

**"Is it down?" monitor:** after the address works, make a free [UptimeRobot](https://uptimerobot.com/free-uptime-monitoring/) account with an HTTP monitor for `https://<your address>/api/health`. It checks every 5 minutes and sends an email. `/api/health` answers 200 only when the server and its database work, and shows no other information. Sources disagree on whether the free plan allows business use; UptimeRobot's own [help page](https://help.uptimerobot.com/en/articles/11604710-who-should-use-uptimerobot-s-free-plan) says it does. Read it when you sign up.

## 4. Before the trial

- ☐ Section 1 passed on both phones
- ☐ The admin email is no longer `admin@pasabuy.local`, which is public: run `npm.cmd run admin -- email` with your own address
- ☐ Permanent HTTPS address works, and the monitor sends a test email
- ☐ Start by itself is on; PASA-BUY came back after a computer restart
- ☐ `npm.cmd run backup` works, and `data/backup-key.txt` is also kept away from this computer
- ☐ One backup was restored as a test ([BACKUP-AND-RECOVERY.md](BACKUP-AND-RECOVERY.md))
- ☐ Settings, Service: support contact, and opening hours if wanted
- ☐ Fees tab: rates, food limit and warning times checked
- ☐ Riders tab: real rider accounts with mobile numbers; the "Pilot Rider" account suspended
- ☐ Rates checked for the areas in "Mapped, but the match needs confirmation" in [DELIVERY-AREAS.md](DELIVERY-AREAS.md)

## 5. The trial

Decided 23 December 2026: only the mapped areas are served. None of the ten areas without a boundary is added. A pin outside every boundary is refused. **A place such as Algon that lies inside a mapped barangay still gets that barangay's rate**, so check the area name in each request.

1. Invite a few people and riders you know. Stay near the admin dashboard.
2. Do the first booking yourself, from request to remittance, with real cash.
3. After each day, check Reports, Remittance, the error list and that a new backup exists.
4. If something goes wrong, tap Pause at the top of any admin screen. Bookings in progress continue.
5. Open to everyone when several days pass without a lost booking or a wrong amount.
