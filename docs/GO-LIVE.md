# Going live: the small invited trial

**Status, 26 December 2026:** the app is ready, the service is not. There is no permanent address, no automatic start and no test on a real phone yet. PASA-BUY still runs on this computer only. Do not invite customers before every box in part 7 is ticked.

**The trial:** 2 to 3 riders and 10 to 20 customers you know.

## What costs money

| Item | Cost |
|---|---|
| PASA-BUY, Cloudflare Tunnel, Geoapify free plan, OneDrive copy, monitor | Free |
| DuckDNS address with Caddy | Free, only if your line has its own public IP address |
| **Domain name** | **Paid every year.** A `.com` was US$11.81 at [Porkbun](https://porkbun.com/tld/com) on 26 December 2026; check the renewal price before you pay |
| Battery backup (UPS) for the computer and router | Paid once, optional. Without it, a power cut stops the service |
| Internet, electricity, mobile data for riders | You already pay these |

Tailscale Funnel also gives a free permanent address, but its [free plan](https://tailscale.com/pricing) is for non-commercial use only. PASA-BUY takes a share of the fee, so do not use it.

## 1. Does your line have its own public IP address?

1. Turn off Cloudflare WARP on this computer. It hides your real line. While it is on, this check gives a wrong answer.
2. Open `https://api.ipify.org` in the browser. Write down the number.
3. Open your router's page, usually `http://192.168.1.1` or `http://192.168.0.1`. Find the **WAN IP** or **Internet IP**.
4. Compare the two numbers.

| Result | Meaning |
|---|---|
| Both are the same | Your own public address. Both ways in part 4 are possible |
| They differ, or the router shows 10.x, 100.64 to 100.127, 172.16 to 172.31 or 192.168 | The line is shared (CGNAT). Only the domain with a tunnel works |

If you are not sure, ask your internet provider: "Does my line have its own public IP address, or is it shared (CGNAT)?" Do not send the numbers to anybody else. Turn WARP on again afterwards if you want it.

## 2. Back up, then start the newest version

The live database is older than the app and is upgraded at the next start. **Make the backup first.** Do these in order, in PowerShell in the PASA-BUY folder.

```powershell
npm.cmd run backup
```

Continue only if it says "Backup saved" and "Encrypted copy saved". Then do the test restore in part 3. After it passed:

```powershell
npm.cmd run build
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1 install
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1 status
```

It must say "running". Open `http://localhost:3000` and sign in as admin.

- PASA-BUY now starts when you sign in to Windows, and again within a minute if it stops.
- After a power cut, turn on the computer **and sign in to Windows**. Nothing runs before that.
- Restart the computer once, sign in, wait 2 minutes and check the page again.
- To stop it: use `remove` in place of `install`. After an update of the app: `remove`, backup, build, `install`.

## 3. One test restore

Follow "Test a restore" in [BACKUP-AND-RECOVERY.md](BACKUP-AND-RECOVERY.md). It opens the newest encrypted copy in a temporary folder, upgrades it, counts the records and deletes it. It never touches the live database. It must end with `RESTORE TEST PASSED`.

Save the text of `data/backup-key.txt` in a password manager or on paper, away from this computer. Without it, the encrypted copies are useless if this computer is lost.

Backups are made once a day, so up to one day of bookings can be lost. During the trial, also run `npm.cmd run backup` after the last delivery.

## 4. The permanent address

`TRUST_PROXY=127.0.0.1` must stay in `.env` for both ways. Without it, sign-in fails and everyone shares one limit for wrong passwords.

### Way A: domain name with a Cloudflare Tunnel (recommended)

It works on every line, and your router stays closed. Cost: the domain only.

1. Buy a domain name. **This is a payment; do it yourself.**
2. Make a free account at [dash.cloudflare.com](https://dash.cloudflare.com/) and add the domain. If you bought it elsewhere, change its name servers to the two that Cloudflare shows. This can take up to a day.
3. In Cloudflare, open **Networking**, **Tunnels**, **Create Tunnel**. Name it `pasabuy`.
4. Choose Windows. Cloudflare shows a command that ends with a long token. **The token is a secret:** do not send it to anybody, also not in a chat.
5. If `cloudflared` is not installed yet: `winget install --id Cloudflare.cloudflared`
6. Open PowerShell **as administrator** and run the command from Cloudflare, `cloudflared.exe service install` followed by your token. The tunnel then starts with Windows.
7. In the tunnel, open **Routes**, **Add route**, **Published application**. Choose the name, for example `app` and your domain. Service URL: `http://localhost:3000`.
8. Open the new address on a phone with Wi-Fi turned off. Sign in.

Cloudflare may change these names; its [own guide](https://developers.cloudflare.com/tunnel/get-started/) is the reference.

### Way B: DuckDNS with Caddy

Only with your own public IP address. Cost: nothing. It is more work, it opens your router to the internet and shows your home IP address to everybody.

1. Make a free name at [duckdns.org](https://www.duckdns.org/) and install its updater for Windows. WARP must stay off, or the updater saves the wrong address.
2. In the router, give this computer a fixed local address. Forward ports 80 and 443 to it, and no other port. Allow Caddy in Windows Firewall.
3. Install [Caddy](https://caddyserver.com/docs/install). Its `Caddyfile` needs these lines, with your own name:

   ```
   yourname.duckdns.org
   reverse_proxy localhost:3000
   ```

4. Start Caddy as a Windows service, as its guide says. It gets the HTTPS certificate by itself and needs ports 80 and 443 for that.
5. Open the address on a phone with Wi-Fi turned off. Sign in.

People who installed the app or turned on alerts under another address must do it again.

## 5. "Is it down?" monitor

After the address works, make a free [UptimeRobot](https://uptimerobot.com/free-uptime-monitoring/) account with an HTTP monitor for `https://<your address>/api/health`. It checks every 5 minutes and sends an email. `/api/health` answers 200 only when the server and its database work, and shows no other information. Sources disagree on whether the free plan allows business use; UptimeRobot's own [help page](https://help.uptimerobot.com/en/articles/11604710-who-should-use-uptimerobot-s-free-plan) says it does. Read it when you sign up.

## 6. Real phones

Do the [phone test on Trento roads](PHONE-TEST-CHECKLIST.md) with one Android phone and one iPhone.

## 7. Before the trial

- ☐ Part 6 passed on both phones
- ☐ The admin email is no longer `admin@pasabuy.local`, which is public: run `npm.cmd run admin -- email` with your own address
- ☐ The permanent HTTPS address works on mobile data, and the monitor sent a test email
- ☐ PASA-BUY came back after a computer restart
- ☐ Backup made, test restore passed, and the backup key is also kept away from this computer
- ☐ Settings, Service: support contact, and opening hours if wanted
- ☐ Fees: rates, food limit and warning times checked
- ☐ People, Riders: 2 to 3 real rider accounts with mobile numbers; the "Pilot Rider" account suspended
- ☐ People, Customers: old test accounts deleted
- ☐ Rates checked for the areas in "Mapped, but the match needs confirmation" in [DELIVERY-AREAS.md](DELIVERY-AREAS.md)
- ☐ Each rider knows: never buy before the app says so, and call the admin when the phone dies

## 8. The trial

Decided 23 December 2026: only the mapped areas are served. None of the ten areas without a boundary is added. A pin outside every boundary is refused. **A place such as Algon that lies inside a mapped barangay still gets that barangay's rate**, so check the area name in each request.

1. Do the first booking yourself, from request to remittance, with real cash.
2. Then invite the riders and customers. Call each new customer once, because numbers are not checked by SMS. Stay near the admin screen.
3. After each day, check open problem reports, Remittance, the error list and that a new backup exists.
4. Once a week, read **Money**, **Trial report**: requests, accepted, completed, failed, delivery time and repeat customers.
5. If something goes wrong, tap Pause at the top of any admin screen. Bookings in progress continue.
6. Open to everyone when several days pass without a lost booking or a wrong amount.
