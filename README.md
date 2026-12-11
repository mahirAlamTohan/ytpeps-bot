# PillJot

Order desk for ytpeps.com: a mirror of the store in SQLite, a paste-and-price
order form, and saved store profiles. Website only — no bots, no Chromium, no
queue.

Built for a $10 VPS: one Node process, one SQLite file, cron for the sync.

```
next.js (app router)  ─┬─ /login            the gate (one password → signed cookie)
                       ├─ /                 dashboard — live stats + event feed
                       ├─ /orders           order book: lines, recipient, tracking
                       ├─ /orders/new       paste an address + order list → price → order
                       ├─ /logs             activity stream (orders, edits, sync)
                       ├─ /notifications    alerts: tracking, status, cancellations
                       ├─ /settings         config + schedules + account + addresses
                       ├─ /api/cron         system tick (runs whatever is due)
                       └─ /api/health       json status (public, no counts of secret things)
SQLite (WAL)  ←  drizzle orm  ←  src/lib/db/schema.ts
```

One store account, ever — the desk logs in as you. The password is AES-256-GCM
sealed with `CREDENTIALS_KEY` before insert and only decrypted inside the server
action that logs in. It cannot be edited: disconnecting is a soft delete that
keeps the row (so past orders keep their author) and wipes the sealed password,
after which a fresh account can be connected.

## Bulk order page

`/orders/new` takes a paste in the shape customers actually send:

```
Name : Gus Tarrant
Address :4322 McGinn Drive
City:Little River
State:SC 2
Postal code:9566
country: USA
phone no: +1 7604094153

Order

  TSM10  x 2 KIT
  RT30  x 5 KIT
```

Rules the parser enforces (`src/lib/parse-order.mjs`):

1. Text is normalised first — zero-width chars stripped, tabs and runs of spaces
   collapsed, CRLF unified.
2. The split point is the **last standalone `Order` line** (case-insensitive, optional
   colon). Everything above is the address, everything below is the item list.
   `Order: RT30 x 5, ...` on one line also works.
3. Address lines are `key : value`; keys are matched loosely (`postal code`, `zip`,
   `pin code`, `phone no`, `tel`, `state`, `province` …). Unknown keys are reported,
   not silently dropped.
4. Items are `<sku or name> <qty>`, one per line or comma-separated. The quantity
   is the **last number** on the line, the identifier is everything before it:
   `TSM10 x 2 KIT`, `TSM10 2`, `tc10 - 9`, `MT2 --- 5`, `BPC-157 10`,
   `Retatrutide 30mg x 2`, `2 x TSM10`. Lines without a quantity, without a
   letter in the identifier, a zero/negative quantity or a quantity over 9999 are
   rejected rather than guessed.
5. Identifiers resolve against the local catalogue: exact SKU first, then exact
   product name, then a **unique** partial name. Ambiguous input (`BPC-157` when
   three BPC products exist) is refused, never silently picked. Lines that
   resolve to the same product merge (`RT30 5` + `Retatrutide 30mg x 2` = 7).
6. Duplicate SKUs merge into one cart line; quantities are absolute.

Press **Ctrl+/** (or ⌘/ on macOS) in the paste area, or the **Add item** button,
to open the catalogue palette: type a SKU or a name, ↑/↓ to move, Enter inserts
`SKU x 1` at the caret.

The **(i)** beside *Intake* opens the parser rule book — every accepted address
label, every line shape, and how matching works. Mistakes are phrased as fixes,
not field names: *"You're missing a phone number — add a line like `phone no: +1
7604094153`"*, and an unknown product gets *"no match — did you mean RT30?"*.

The preview is client-side and instant; the server action re-parses the same text
before touching the store, so what you see is what gets ordered. Quote and order go
through the same endpoints the website uses (`/order-quotes` → `/orders`).

## Order safety

Three things stand between a paste and a real order:

- **One at a time.** `src/lib/order-queue.ts` takes a SQLite lease (30 s wait,
  2 min stale takeover, refreshed while a long placement runs) so two tabs,
  two devices or two processes cannot interleave on the store's per-account
  cart. A second submit waits, then either runs or says
  *"another order is being placed right now"*.
- **Once per order.** A 15-minute fingerprint of (login, ship-to, lines) means a
  double click, a retry after a timeout or a second tab returns the order that
  already exists instead of buying it again.
- **Cancel from the desk.** Rows that are `pending` + `unpaid` get a **cancel**
  control; the action re-checks both fields before calling the store, then
  mirrors the new status immediately.

The catalogue mirror carries `available`: anything the store stops listing is
flagged on the next sync, drops out of the picker and gets its own line in the
ledger (*"NMA — no longer sold — take it out of the paste"*) instead of a vague
"no match".

Store edge cases get sentences rather than status dumps: `429` → *"the store is
rate-limiting requests, nothing was placed — wait a minute"*, `5xx` →
*"the store is not answering properly, nothing was placed"*, `INVALID_ADDRESS` →
*"the store rejected the address: postal code or phone format is invalid"*, `409
INSUFFICIENT_STOCK` → the store's own message, and every store call has a 20 s
timeout so a silent stall cannot wedge the queue.

## Package manager

Bun only: `bun install`, `bun run <script>`, `bunx <bin>`. There is no
`package-lock.json` — `bun.lock` is the lockfile.

## Access

One operator, one password. `APP_PASSWORD` is the whole gate: signing in sets an
HttpOnly cookie holding a timestamp signed with `AUTH_SECRET` (or the password
itself when that is unset), valid for 30 days, and `src/proxy.ts` sends every
other page and route handler to `/login` without it.

- **`APP_PASSWORD` unset in development** → the desk is open, so `bun dev` stays
  frictionless.
- **`APP_PASSWORD` unset in production** → every page answers `503`, because a
  desk full of customer addresses and a live store session must not be readable
  by whoever finds the URL.
- `/api/cron` does not use the cookie — it has its own shared secret, and it
  fails closed when `SYNC_SECRET` is missing. `/api/health` stays public for
  uptime probes and leaks nothing but counts.
- Rotating `APP_PASSWORD` or `AUTH_SECRET` signs every session out.

## Quick start

```bash
cp .env.example .env      # set CREDENTIALS_KEY, leave DEMO_MODE=true to start
bun install
bun run db:push           # create the sqlite tables
bun run seed              # optional: 144 products + 2 sample orders from real captures
bun run dev               # http://localhost:3000
```

## Production (the $10 VPS)

```bash
# 1. code + env
git clone … /opt/pilljot && cd /opt/pilljot
cp .env.example .env       # set APP_PASSWORD, SYNC_SECRET, CREDENTIALS_KEY,
                           # DEMO_MODE=false, ALLOW_ORDERS=false (flip later)

# 2. install and build
bun install --frozen-lockfile
bun run db:push
bun run build

# 3. run it
APP_PASSWORD=… SYNC_SECRET=… CREDENTIALS_KEY=… bun run start   # next start -p 3000
```

`systemd` unit (`/etc/systemd/system/pilljot.service`):

```ini
[Unit]
Description=PillJot order desk
After=network-online.target

[Service]
WorkingDirectory=/opt/pilljot
EnvironmentFile=/opt/pilljot/.env
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start -p 3000
Restart=always
RestartSec=3
# SQLite writes into ./data — keep the process able to create it
ReadWritePaths=/opt/pilljot/data

[Install]
WantedBy=multi-user.target
```

The scheduler ticks through `scripts/cron.sh` (system crontab, every minute):

```
* * * * * /opt/pilljot/scripts/cron.sh >> /var/log/pilljot-cron.log 2>&1
```

Nightly online backup (uses SQLite's backup API, safe while the server runs):

```
15 3 * * * cd /opt/pilljot && BACKUP_DIR=/var/backups/pilljot /usr/bin/node scripts/backup.mjs --keep 7
```

Health check: `curl -fsS localhost:3000/api/health` → `{"ok":true,…}`. Put the
process behind Caddy/nginx for TLS; the app itself speaks plain HTTP.

`next build` also emits a standalone server (`node .next/standalone/server.js`)
if you prefer copying artifacts instead of running from the repo.

## Environment (boot switches only)

| var | what it does |
|---|---|
| `DATABASE_URL` | SQLite file path, default `./data/app.db` |
| `DEMO_MODE` | `true` = never call the store; quotes are local |
| `ALLOW_ORDERS` | `true` lets a live order actually be created |
| `SYNC_SECRET` | shared secret for `POST /api/cron` (the only external trigger) |
| `CREDENTIALS_KEY` | key material for AES-256-GCM sealing of store passwords |
| `APP_PASSWORD` | the desk's own password; unset in production = 503, unset in dev = open |
| `AUTH_SECRET` | optional extra key for the session cookie (falls back to `APP_PASSWORD`) |

Everything else is **stored in SQLite and edited at /settings** — no redeploy:

| setting | where |
|---|---|
| Store URL, API path | Settings → Store connection |
| Freight fee, free-freight threshold, example paste | Settings → Order desk |
| Sync / prune intervals, retention, job switches | Settings → Schedules |
| Store account, address book | Settings → Store account / Addresses |

## Activity log

`/logs` is an append-only stream in the same SQLite file: every quote, placed
order, failure, config save, account and address edit, sync run and prune. The
page is server-rendered and re-read on navigation — no poller, no timer.

## Notifications

The dashboard's **Events** panel and the header bell are fed by a `notifications`
table written by the sync job:

- a tracking number appears (`kind: tracking`)
- an order changes status, including `cancelled` by the store (`kind: rejected`,
  danger tone)
- a new order shows up (`kind: order`)
- a sync fails (`kind: sync`)

The bell opens **/notifications** (with per-row and bulk mark-read) and carries the
unread count. On the dashboard only, the newest event also appears as a single
line above the title — closing it marks it read and stays closed until something
newer lands. A first import of an existing account is collapsed into one summary
("19 orders mirrored") instead of one alert per historical order. Nothing else
pushes alerts — no email, no bot, by design.

## Schedules

Settings → Schedules lists the jobs, each with an **on/off switch**, a **run now** button, the
interval, when it last ran and when it is due. The system cron ticks **every
minute** and the app decides what is due, so changing an interval needs no
crontab edit:

```
* * * * * /opt/pilljot/scripts/cron.sh >> /var/log/pilljot-cron.log 2>&1
```

Jobs:

- **Store sync** (`cron.syncMinutes`, default 10; set to **60** here) — products,
  orders, statuses, tracking. Also the source of every alert.
- **Prune history** (`cron.pruneMinutes`, **1440** = once a day) — deletes
  activity and read notifications older than `cron.retentionDays` (default 30).

A job switched **off** is skipped by the tick (`{"skipped":true,"message":"switched
off"}`) but **run now** still executes it, which is how you test a job without
arming it. `scripts/cron.sh` reads the app's own `.env`, so no secret ever lives in
crontab.

## Code quality

Four cheap machines do the reading, so a human review starts from facts:

```bash
bun run check         # everything below, in order — the gate before a commit — run it with bun
bun run lint          # eslint 9 flat: strictTypeChecked + jsx-a11y
bun run lint:fix
bunx tsc --noEmit      # types, including the .mjs parser via its .d.mts
bun run test          # parser + tracking assertions
bun run audit:dead    # knip: unused files, exports, dependencies
bun run audit:rules   # ast-grep: structural rules in tools/astgrep
bun run probe         # adversarial HTTP suite (needs a running server)
bun run scenarios     # DB/state scenarios against a copy of the database
bun run format        # prettier
```

`tools/astgrep` holds the rules that lint cannot express — array index as a
React key, `JSON.parse` outside a try, clock reads during render (hydration
mismatch), `.sort()` without a comparator, empty catch blocks, hardcoded hex
colours. Add a rule there whenever a bug class repeats.

## Theme

shadcn/ui components over a three-tier token system: `base-100` page, `base-200`
card, `base-300` inner surface; `front-100/200/300` text tiers; `primary-100..900`
blue; `info/success/warning/danger` + `*-bg` pairs.

Light only — one palette, no toggle, no `localStorage` theme key, no flash. To rebrand,change the nine `--primary-*` values in `globals.css` —
nothing else.

## Docs

- `docs/ytpeps-api.md` — the reverse-engineered store API (auth, endpoints, gotchas)
- `docs/architecture.md` — why this shape, sizing, cron, SQLite limits
- `docs/hardening.md` — threat model, the full abuse matrix, colour contract
- `docs/captures/` — the raw responses this was built from
- `data/products.json` — 144-product catalogue snapshot
