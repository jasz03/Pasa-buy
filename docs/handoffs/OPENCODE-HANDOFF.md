# PASA-BUY — OpenCode handoff

**Last updated:** 20 December 2026  
**Branch:** `main`  
**Latest verified code commit:** `a8afc28` — `feat(db): introduce versioned migration framework`  
**Handoff commit:** the docs-only commit that adds/updates this file (HEAD on `main`; verify with `git log -1`)  
**Working tree after handoff commit:** clean  
**Current increment:** Priority 1 complete. **Priority 2 has not been started.**

## Read first

1. `docs/handoffs/OPENCODE-HANDOFF.md` (this file)
2. `docs/PROJECT-STATUS.md` — takeover review, verification, gaps vs blueprint, roadmap
3. `docs/BACKUP-AND-RECOVERY.md` — backup, restore and migration recovery runbook
4. `README.md` — how to run the pilot, rules and limits
5. `docs/superpowers/plans/2026-12-20-pilot.md` and `.superpowers/sdd/pilot/progress.md` — historical Codex plan/ledger

---

## A. Task completed

**Name and priority:** Priority 1 — Versioned Database Migrations and Safe Upgrade Path (from `docs/PROJECT-STATUS.md` §12).

**What was implemented**

- New `server/migrations.js`:
  - `migrations`: ordered, append-only definitions `{ id, name, before?(db), sql }`.
  - Migration 1 `baseline pilot schema`: creates `users`, `sessions`, `config`, `quotes`, `orders` (with generated `customerId`, `riderId`, `status` columns), `one_active_cod` index and `events`, all with `IF NOT EXISTS`.
  - Migration 2 `one active trip per rider`: a `before(db)` preflight refuses to upgrade if any rider holds more than one order whose status is not `completed`/`cancelled`, naming the rider and order ids; then creates unique partial index `one_active_trip` on `orders(riderId)` where `riderId IS NOT NULL AND status NOT IN ('completed', 'cancelled')`.
  - `runMigrations(db, { definitions, now })`: validates definitions (positive strictly increasing ids, unique names, non-empty SQL, function `before` if present), ensures `schema_migrations(id INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, appliedAt INTEGER NOT NULL)`, verifies stored history (SHA-256 checksum over id + name + normalized SQL, name, known id, consecutive prefix), then applies each pending migration inside its own `BEGIN IMMEDIATE ... COMMIT` transaction along with its history row. It re-checks the history row inside the write lock so concurrent/repeated starts do not run a migration twice. On failure the transaction rolls back and `MigrationError` is thrown with `Migration <id> (<name>) failed and was rolled back: <reason>` and the original error as `cause`. Applied migrations are never re-run.
  - `MigrationError` class. `runMigrations` returns `{ applied, version }`, where `version` is `MAX(id)` from `schema_migrations` (0 for none).
- New `server/sqlite.js`: `transaction(db, work)` moved out of `db.js` to avoid a circular import. It begins `BEGIN IMMEDIATE`, commits, and rolls back on error (preserving the original error if SQLite already closed the transaction).
- `server/db.js`: removed the inline schema block; `openDatabase(path, { now = Date.now } = {})` now sets `PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;`, calls `runMigrations(db, { now })` before seeding config or staff, closes the database if anything in startup throws, and re-exports `transaction` so existing imports (e.g. `server/app.js`) are unchanged.
- New `test/migrations.test.js` (7 tests): fresh database applies and records migrations once with stable timestamps; legacy database (old schema, no `schema_migrations`) upgrades in place with every row/event/snapshot preserved and serves the real app with old credentials; a current-schema database that already has `one_active_trip` but no history is adopted cleanly; a legacy database with a rider holding two active orders fails safely, leaves migration 1 recorded and migration 2 unapplied with no index, then upgrades after the conflict is resolved and the index blocks new duplicates; a failing migration rolls back all statements and can be retried, then becomes a no-op; applied migrations cannot be edited, downgraded or reordered, unknown history is refused and invalid definitions fail before touching the DB; a non-idempotent migration runs once across separate connections.
- `docs/BACKUP-AND-RECOVERY.md`: what to protect, tested online `VACUUM INTO` backup command, verification command, restore steps, migration failure handling (including duplicate-trip conflict), verification results and limitations.
- Updated `.gitignore` with `backups/`; updated `README.md` and `docs/PROJECT-STATUS.md`.

**Why it was necessary**

Every subsequent roadmap increment needs schema changes (config versions, order timeline/receipt fields, account status, saved addresses, ledger tables, etc.). Previously the schema was applied with inline `CREATE TABLE IF NOT EXISTS` on every start, with no way to alter existing installations, no execution history and no protection against partial/failed changes. The `one_active_trip` index added in the previous increment also had no safe upgrade path for a legacy database containing duplicate active trips. This framework makes upgrades deterministic, recorded, transactional, testable and recoverable.

---

## B. Files changed

**New files**

| File | Purpose |
|---|---|
| `server/migrations.js` | Migration definitions (1, 2), `runMigrations`, `MigrationError`, checksums and validation. |
| `server/sqlite.js` | Shared `transaction(db, work)` helper. |
| `test/migrations.test.js` | 7 automated migration/upgrade tests. |
| `docs/BACKUP-AND-RECOVERY.md` | Backup, restore and migration-failure runbook. |
| `docs/handoffs/OPENCODE-HANDOFF.md` | This handoff. |

**Modified files**

| File | Change |
|---|---|
| `server/db.js` | Uses `runMigrations`; no inline schema; startup wrapped to close DB on error; accepts optional `{ now }`; re-exports `transaction`. |
| `.gitignore` | Added `backups/`. |
| `README.md` | Added database upgrade note, linked backup runbook and handoff; updated backup wording. |
| `docs/PROJECT-STATUS.md` | Updated verification, schema, feature status, DB issues, deployment, roadmap and working agreements for Priority 1. |

**Deleted files:** none.

**Important functions, APIs, tables and migrations affected**

- Functions: `runMigrations`, `MigrationError`, `migrations`, `transaction`, `openDatabase`.
- HTTP API: **unchanged** (no route or payload changes in this increment).
- New table: `schema_migrations(id, name, checksum, appliedAt)`.
- Migrations: `1` `baseline pilot schema`, `2` `one active trip per rider`.
- Indexes: `one_active_cod` (migration 1), `one_active_trip` (migration 2).
- Startup ordering: `openDatabase` → PRAGMAs → `runMigrations` → config seeding (`INSERT OR IGNORE`) → staff seeding when `path !== ':memory:'` and `users` is empty.
- Existing databases upgraded on restart: `data/pasa-buy.sqlite` (2 users, 0 orders, integrity ok) and `.superpowers/sdd/pilot/qa-db/pilot.sqlite` (QA data, integrity ok). A local, git-ignored pre-migration backup of the live DB exists at `backups/pasa-buy-2026-12-20T06-53-54-731Z.sqlite`; do not commit it.

---

## C. Verification

All results below were actually executed on 20 December 2026, Windows, Node v24.15.0.

| Check | Command | Result |
|---|---|---|
| Migration tests | `node --test test/migrations.test.js` | **7 passed, 0 failed** |
| Full automated suite | `npm test` (`node --test test/*.test.js`) | **25 passed, 0 failed** (api 8, migrations 7, matching 2, pricing 8) |
| Production build | `npm run build` | **Success**, output ends with `✓ built in ...` (see note below) |
| Staff dashboard browser QA | `node qa/ops.mjs` | **Passed** |
| Storefront search/map/desktop+mobile QA | `node qa/browser.mjs` | **Passed** |
| Staff login + custom-zone QA | `node qa/accounts.mjs` | **Passed** |
| Customer mobile journey QA | `node qa/customer.mjs` | **Passed** (final run against servers restarted on the latest code) |
| Online backup procedure | `VACUUM INTO` snippet on live DB and synthetic WAL DB | **Passed** — backup integrity ok, 2 users, 0 orders |
| Restore rehearsal | opened a temp copy of the pre-migration backup with `openDatabase` | **Passed** — migrations 1 and 2 applied, 2 users, 3 config rows, integrity ok |
| Live upgrade | restarted `server/index.js` (3000) and `qa/serve.mjs` (3100) | **Passed** — both DBs list migrations 1 and 2; row counts preserved; `PRAGMA integrity_check` = ok |

**Build note:** Vite prints known `lucide-react` `"use client"` MODULE_LEVEL_DIRECTIVE warnings to stderr; PowerShell therefore shows exit code 1 even though the build succeeds (`✓ built in ~0.6–0.7s`). This was already true before this increment.

**Server state at handoff:** `node server/index.js` on `http://127.0.0.1:3000` and `node qa/serve.mjs` on `http://127.0.0.1:3100` were left running on the latest code. Restart them after backend changes by stopping the node processes whose command line matches `qa/serve.mjs` or `server/index.js`, then starting them again in the background. The live DB is `data/pasa-buy.sqlite`; the QA scripts `browser.mjs`, `accounts.mjs`, `customer.mjs` expect the port-3100 server and `.superpowers/sdd/pilot/qa-db/accounts.txt`.

**Known limitations of this increment**

- Backups are manual only; no scheduled/off-host encrypted backup or PITR. Runbook in `docs/BACKUP-AND-RECOVERY.md`.
- No down-migrations; rollback is restore-from-backup.
- Migration checksum covers `id`, `name` and `sql`, not the `before` hook body. Keep preflight hooks read-only (they run inside the migration transaction before the SQL).
- SQLite single-host only; no PostgreSQL/PostGIS path yet.
- Legacy databases containing a rider with duplicate unfinished orders still refuse to start until an operator resolves the conflict (intentional; do not auto-pick which order to release).
- All previously reported gaps and known issues in `docs/PROJECT-STATUS.md` §5–§8 remain open except the migration-system and backup-procedure items.

---

## D. Git checkpoint

- **Current branch:** `main`
- **Feature commit:** `a8afc28` — `feat(db): introduce versioned migration framework`
- **Handoff commit:** the docs-only commit containing this file, message `docs: add OpenCode handoff for priority 1` (HEAD after committing; check `git log --oneline -6`).
- **Working tree:** clean after the handoff commit (`git status --short` empty).
- **History:**
  - `5076255` — `chore: baseline PASA-BUY pilot as verified from Codex session`
  - `ab07243` — `fix: allow a rider only one active delivery at a time`
  - `3b5225f` — `docs: add takeover review, verification report and roadmap`
  - `a8afc28` — `feat(db): introduce versioned migration framework`
  - next — `docs: add OpenCode handoff for priority 1`
- No secrets, env files, databases, backups, `dist/` or test data are tracked. `data/`, `backups/`, `.superpowers/`, `dist/`, `node_modules/`, `*.sqlite*` are ignored.

---

## E. Remaining work

### Next recommended task — Priority 2: Server-side concurrency checks for admin configuration

**Current state (as of `a8afc28`):**

- `config(key TEXT PRIMARY KEY, value TEXT NOT NULL)` stores three JSON values: `settings`, `menu`, `zones`.
- `server/app.js` `persist(key, value, user)` is last-write-wins: `PUT /api/settings`, `PUT /api/menu`, `PUT /api/zones` validate input then overwrite `config.value` and append an `events` row. There is no server-side version check.
- Client-side stale checks are advisory only:
  - `src/OpsSettings.jsx` `Fees.submit` (around lines 62–65) fetches `api('state')` and compares `JSON.stringify(latest.settings)` with `original` before `api('settings', next, 'PUT')`.
  - `src/OpsSettings.jsx` menu save (around lines 281–288) fetches latest `menu` before `api('menu', { items: latest }, 'PUT')`.
  - `src/Map.jsx` ZoneEditor (around lines 72–83) loads `api('zones')` and saves `api('zones', { zones: next }, 'PUT')` — add a stale check here too.
- `GET /api/state` returns `settings` and `menu` to every caller (including guests/customers); `GET /api/zones` is admin-only.

**What to build (acceptance criteria from `docs/PROJECT-STATUS.md` §12):**

- Server-side version metadata for `settings`, `menu` and `zones` (e.g. integer version and/or `updatedAt`/`updatedBy`). Add a **new migration 3** via `server/migrations.js` (never edit migrations 1 or 2); backfill existing rows deterministically so current databases (`data/pasa-buy.sqlite`, QA DB, legacy upgrades) keep working.
- Decide and document the API contract; suggested: mutations must send the version they edited (e.g. `PUT /api/settings` body `{ version, settings }` or an `If-Match`/`version` field), server compares inside the `BEGIN IMMEDIATE` transaction, returns `409` with a clear error on stale/missing version, and returns the new version on success. Keep backward compatibility in mind and update the existing API tests/QA scripts if the request shape changes.
- `GET /api/state` / `GET /api/zones` expose the current versions so the UI can send them back.
- UI: `OpsSettings.jsx` Fees and Menu and `Map.jsx` ZoneEditor send the version they loaded, show the server's stale error, and refresh/resync the form; remove or keep the advisory JSON comparison as a secondary guard.
- Tests: two concurrent saves in `test/api.test.js` or a new test file — first succeeds (200), second stale save returns 409 and leaves stored value unchanged; correct-version save succeeds and increments version; quote snapshot lock still isolates existing quotes/orders from settings changes; legacy DB upgrade via migration 3 preserves values; browser QA updated if the flow changes.
- Preserve settings validation, quote-time snapshots, pricing rules, RBAC (`admin` only) and audit `events`.

### Later roadmap (in order; see `docs/PROJECT-STATUS.md` §12)

3. Order history fidelity + printable HTML receipt (store quoted unit prices separately from actual purchase prices; expose timeline/events to owner, assigned rider, admin).
4. Account management & suspension (admin list/search customers and riders, suspend/reactivate, revoke sessions; suspended users cannot log in and existing sessions become invalid; audit events; UI + API tests).
5. Server-side revenue reporting (`GET /api/revenue?from=&to=` with PHT date filtering, completed-only, aggregation, pagination; UI stops filtering client-side).
6. Security hardening (`TRUST_PROXY` configuration, Secure cookies behind TLS proxy, security headers/CSP, extra rate limits, `/api/health`, session/quote cleanup, failed-login audit).
7. Saved addresses + server-persisted shopping list.
8. Better catalogue & matching (server-side match endpoint, aliases/synonyms, variants/options, stock/availability reasons, preparation windows).
9. Zone completeness (polygons for 10 uncovered tariffs, multiple shapes, remote sub-areas, verified Cuevas split) + dispatcher pin review.
10. Purchase evidence (receipt photo upload, private storage) + rider advance/remittance ledger + failed-delivery exception flow.
11. Merchant/kitchen roles and dispatch (branch records, staff logins, accept/reject timers, ready status, reassignment before purchase, notifications/outbox).
12. Finance/payouts and online payments (hosted gateway, webhook verification, refunds).

### Outstanding bugs / technical risks (from `docs/PROJECT-STATUS.md` §6–§8)

- Pending wait request can be silently lost if rider completes delivery before admin confirms (`waitRequested` stays true); decide policy.
- Admin configuration writes are last-write-wins (Priority 2).
- `simpleRing` rejects consecutive collinear boundary corners (valid concave rings are accepted).
- Admin can add Big Volume to an `open` order before a rider claims it — confirm intended.
- `/api/state` returns full order history unpaginated every 7 seconds; `/api/revenue` has no date params.
- Sessions, quotes and events are never pruned; events duplicate PII snapshots.
- Minor frontend issues: stale bag item count if admin removes an item; no SPA fallback for deep links; accessibility items (focus restore, live announcements).
- `/api/locate` has no request schema (fails closed).
- Rider UI still shows “Claim order” while a delivery is active (server now returns 409); disable/hide with explanation.
- No DB foreign-key enforcement (`PRAGMA foreign_keys` not enabled), snapshot-only JSON model, no order snapshot `schemaVersion`.
- Security gaps listed in `docs/PROJECT-STATUS.md` §7 (proxy/TLS awareness, headers, MFA/lockout, suspension/revocation, session expiry policy, partial in-memory rate limits, plaintext `accounts.txt`, PII retention, OSM tile policy, upload validation).

### Decisions that require the owner's approval before changing business rules

- Platform share (currently default **0%**) and allocation of the six extras (rain, wait, volume, remote, etc.) between rider/platform; failed-delivery-after-purchase and custody/loss policy; rider cash limits; cancellation policy and reason codes.
- Whether a pending wait request must be resolved before delivery completion.
- Whether admin may mark Big Volume on an `open` order before claim.
- Backup cadence, off-host/encrypted storage, retention periods and PII deletion policy.
- Merchant/restaurant model details (when reaching Priority 11) and online payment provider (later).
- Do not invent any of these rules; document open questions instead.

---

## F. Codex continuation instructions

Copy the block below as the next Codex prompt.

```text
You are taking over PASA-BUY from OpenCode as the primary development agent. Do not rebuild the project; continue the existing implementation.

CONTEXT / WHAT OPENCODE ACCOMPLISHED
- Took over the verified Codex pilot (commit 5076255), fixed the one-active-delivery-per-rider rule (ab07243, API 409 + `one_active_trip` partial unique index + API test), and wrote docs/PROJECT-STATUS.md with the full review, verification, gap analysis and roadmap (3b5225f).
- Completed Priority 1 — Versioned Database Migrations and Safe Upgrade Path — in commit a8afc28 ("feat(db): introduce versioned migration framework").
- Files added by Priority 1: server/migrations.js, server/sqlite.js, test/migrations.test.js, docs/BACKUP-AND-RECOVERY.md, docs/handoffs/OPENCODE-HANDOFF.md.
- Files modified by Priority 1: server/db.js, .gitignore, README.md, docs/PROJECT-STATUS.md.
- No files were deleted. No HTTP API routes changed in Priority 1.

CURRENT VERIFIED STATE
- Branch: main. Latest verified code commit: a8afc28. After that there is only the docs handoff commit ("docs: add OpenCode handoff for priority 1") followed by your own work. Verify with `git status`, `git log --oneline -8`.
- Automated tests: 25/25 passing via `npm test` (api 8, migrations 7, matching 2, pricing 8) on Node v24.15.0.
- Production build: `npm run build` succeeds (Vite prints benign lucide-react "use client" warnings to stderr; PowerShell may show exit code 1 — look for "✓ built").
- Browser QA: `node qa/ops.mjs`, `node qa/browser.mjs`, `node qa/accounts.mjs`, `node qa/customer.mjs` all passed. The last three use the QA server `node qa/serve.mjs` at http://127.0.0.1:3100 and its own database under .superpowers/sdd/pilot/qa-db. The live app `node server/index.js` runs at http://127.0.0.1:3000 using data/pasa-buy.sqlite.
- Database schema changes now go through server/migrations.js: schema_migrations(id, name, checksum, appliedAt). Migration 1 = baseline pilot schema, migration 2 = one active trip per rider. Both project databases were upgraded in place and verified.
- Backups are manual; see docs/BACKUP-AND-RECOVERY.md. `backups/` is git-ignored.

FIRST STEPS
1. Run `git status`, `git log --oneline -8`, `npm test`, and `npm run build` to confirm the baseline yourself.
2. Read docs/handoffs/OPENCODE-HANDOFF.md, docs/PROJECT-STATUS.md, docs/BACKUP-AND-RECOVERY.md, README.md, and .superpowers/sdd/pilot/progress.md.
3. Work on ONE logical increment at a time. Follow the existing Node 24 + Fastify + node:sqlite + React 19/Vite + Leaflet + Zod architecture and the project's TDD/documentation/git protocol (implement, test, regression test, build, review, update docs, commit, update docs/handoffs/OPENCODE-HANDOFF.md).

EXACT NEXT TASK — Priority 2: Server-side concurrency checks for admin configuration
- Problem: `PUT /api/settings`, `PUT /api/menu` and `PUT /api/zones` in server/app.js use `persist()` (last-write-wins). Stale checks exist only client-side (src/OpsSettings.jsx Fees and Menu; src/Map.jsx ZoneEditor has none).
- Implement server-side version metadata for `settings`, `menu` and `zones` using a NEW migration 3 in server/migrations.js (never edit migrations 1 or 2). Backfill existing rows so current databases upgrade cleanly.
- Expose versions to the admin UI, require the edited version on PUT, check it inside the BEGIN IMMEDIATE transaction, return 409 with a clear error on stale writes, and return the new version on success.
- Update src/OpsSettings.jsx (Fees, Menu) and src/Map.jsx (ZoneEditor) to send the loaded version, show the stale error, and resync/refresh. Update QA scripts if request shapes change.
- Add tests: first save 200, concurrent stale save 409 with stored value unchanged, correct-version save increments version, legacy upgrade via migration 3 preserves data, quote snapshot locking and pricing rules remain unchanged, RBAC stays admin-only.
- Acceptance criteria are in docs/PROJECT-STATUS.md §12 row 2. After that increment is fully verified and committed, update docs/handoffs/OPENCODE-HANDOFF.md and stop to report before starting Priority 3.

MUST NOT BE REWRITTEN OR BROKEN
- Existing customer, rider and admin features, routes and UI flows.
- Pricing engine and business rules in server/pricing.js and server/orders.js: all 28 tariffs × day/night, Asia/Manila cutoffs, 300-second quote lock, six charges, `platform = round(fee × share / 100)`, `riderPay = fee − platform`, food is reimbursement only, completed-only revenue, integer centavos, quote-time settings snapshots, per-line price approval above quote.
- Auth/RBAC: roles customer/rider/admin, Argon2id password hashing, HttpOnly SameSite=Strict session cookies, origin check, rate limits, role and ownership checks on every route.
- Database invariants: one active COD order per customer (`one_active_cod`), one active trip per rider (`one_active_trip`), all order mutations in BEGIN IMMEDIATE transactions with events audit rows, migration runner behavior and migration checksums.
- Migration history: never edit/reorder/delete migration 1 or 2 or any applied migration; always append migration 3+ in server/migrations.js with tests.

STRICT RULES
- Never reset Git or discard user work. Never delete working functionality without justification. Never expose secrets or commit data/, backups/, .superpowers/, dist/, .env* or *.sqlite*.
- Test only with isolated temporary/QA databases; never modify or seed test data into live data/pasa-buy.sqlite. Take a backup before upgrading a real database.
- Business decisions that require owner approval (platform share/extras allocation, failed-delivery/custody policy, cash limits, wait-request resolution, Big Volume on open orders, backup schedule/retention, merchant/payment decisions) must be documented as open questions, not invented.
- Do not start Priority 3 or any unrelated feature until Priority 2 is complete, verified, committed and documented in docs/handoffs/OPENCODE-HANDOFF.md. Then present the completion report and updated Codex handoff.
```
