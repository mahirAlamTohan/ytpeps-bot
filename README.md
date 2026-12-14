# PillJot — order desk for ytpeps.com

A single-operator desk for placing bulk orders on **ytpeps.com** on behalf of other
people. Paste the address block and the order lines, check the priced ledger,
submit. Everything else — the catalogue mirror, statuses, tracking numbers,
alerts — is pulled from the store by one cron tick and stored in one SQLite file.

Money never moves here. Payment and cancellation stay on the store.

![Dashboard](docs/screenshots/dashboard.png)

| Screen | Route | Screenshot |
|---|---|---|
| Dashboard | `/` | [dashboard.png](docs/screenshots/dashboard.png) |
| Orders | `/orders` | [orders.png](docs/screenshots/orders.png), [detail dialog](docs/screenshots/orders-detail.png) |
| Make order | `/orders/new` | [make-order.png](docs/screenshots/make-order.png), [filled](docs/screenshots/make-order-filled.png) |
| Activity log | `/logs` | [logs.png](docs/screenshots/logs.png) |
| Notifications | `/notifications` | [notifications.png](docs/screenshots/notifications.png) |
| Settings | `/settings` | [settings.png](docs/screenshots/settings.png) |
| Login gate | `/login` | [login.png](docs/screenshots/login.png) |

---

## What it does

- **Paste-to-order.** One textarea takes a pasted customer message: address block,
  the word `Order`, then lines like `TSM10 x 2 KIT`. The parser is pure and shared
  by the browser and the server action, so the preview and what actually executes
  cannot disagree.
- **Prices against the store, not against a guess.** The line totals come from the
  mirrored catalogue; the authoritative subtotal, freight and total come from the
  store's own quote endpoint before anything is placed.
- **One store account, sealed at rest.** The store password is AES-256-GCM
  encrypted with `CREDENTIALS_KEY` and never rendered back to the browser.
- **Mirror + alerts.** A cron-driven sync copies products, orders, statuses,
  tracking numbers and parcels into SQLite, and turns changes into notifications
  on the dashboard and `/notifications`.
- **Quote-only mode.** With `ALLOW_ORDERS` unset or not exactly `true`, the desk
  prices the order, cleans up after itself and creates nothing.
- **Auditable.** Every quote, place, failure, config save, account change and sync
  run is append-only in `/logs`.

What it does **not** do: take payments, issue refunds, edit orders at the store,
manage shipping labels, or serve multiple users. One password, one operator, one
store account.

---

## Feature reference

| Route | What it does | Notes |
|---|---|---|
| `/` | KPI tiles (products, orders, tracking, unpaid), status pipeline, fulfilment figures, latest events strip, event list | All counts read the local mirror, never the store |
| `/orders` | Search + status filter over the last 500 mirrored orders; a row opens a detail dialog with address, line items, parcels and events; tracking copies in one click | Cancel (with confirm) appears only for `pending` + `unpaid`; the row updates optimistically |
| `/orders/new` | The paste form: intake pane, live priced ledger, saved-address insert, product palette (`Ctrl`/`Ctrl+/`), example paste, clear, submit | Submit is disabled until the address parses and every SKU resolves |
| `/logs` | Activity stream with kind filters and expandable detail + metadata | Server-rendered; no poller, no refresh button |
| `/notifications` | Alerts written by the sync (tracking, status, cancellation, new order, sync failure) with read state and filters | Bell badge in the header links here |
| `/settings` | Store URL + API path, freight rules, example paste, job switches, intervals, recent sync runs, crontab line, store account, address book | Everything except boot switches is stored in SQLite |
| `/login` | Password gate | Only shown when `APP_PASSWORD` is set |
| `POST /api/cron` | Runs whatever job is due (or `?force=sync` / `force=prune` / `force=all`) | Requires `x-sync-secret`; fails closed if `SYNC_SECRET` is unset |
| `GET /api/health` | Counts, last sync, whether ordering/gate/credentials are configured | Behind the session gate; not public |

---

## How an order is placed

```
paste ──► parseBulkOrder()            src/features/orders/lib/parser/  (pure, no IO)
        ├─ split at the last "Order" line
        ├─ address: key : value, ~60 aliases per field
        └─ lines:   "<sku|name> <qty> [kit]", commas and "2 x SKU" also parse
              │
              ▼
        resolveItems() against products where available = 1
        ├─ unknown SKU  →  error, with "did you mean" from Levenshtein
        ├─ delisted SKU →  "no longer sold by the store"
        └─ out of stock, or qty > stock → refused before the store is touched
              │
              ▼
        withOrderQueue()                src/lib/order-queue.ts
        └─ SQLite lease (120 s stale, 20 s heartbeat) — one placement at a time
              │
              ▼
        YtpepsClient                    src/lib/ytpeps/client.ts
        ├─ login (token cached in kv, refreshed on 401)
        ├─ reuse an identical store address, else create one
        ├─ clear the cart, add every line (6 at a time)
        ├─ POST /order-quotes  → authoritative prices + single-use token
        └─ POST /orders        → the order exists
              │
              ▼
        rememberOrder(fingerprint)     15-minute idempotency window on
                                       sha256(profile + ship-to + lines)
```

Failure handling is deliberately loud and clean: any error after the store was
touched deletes the address it just created, empties the cart, logs
`order_failed`, and shows the mapped store message next to the paste instead of a
crash page.

The submit button is guarded on the client by `sessionAlive()` (a non-secret
`pj_auth` cookie): if the 30-day session has gone, the draft is parked in
`sessionStorage`, and you are sent to `/login` to come back to it.

The intake itself is a draft on the device: every edit is saved to
`localStorage` (`pilljot.draft.paste`), so navigating to another page, reloading,
or closing the tab and coming back restores the paste exactly. A placed order
clears the stored draft; the **Clear** button removes it too. A small `draft`
mark appears in the Intake header while a restored draft is showing.

---

## How the mirror stays current

One system crontab line ticks every minute:

```
* * * * * /opt/pilljot/scripts/cron.sh >> /var/log/pilljot-cron.log 2>&1
```

`scripts/cron.sh` sources the app's `.env`, posts `x-sync-secret` to
`http://127.0.0.1:${PORT:-3000}/api/cron`, and logs the status code. The app
decides which job is due:

| Job | Default interval | What it does |
|---|---|---|
| `sync` | `cron.syncMinutes` (60) | `GET /products`, then every page of `GET /orders`; fetches `GET /orders/{id}` only for orders that are new or whose status moved; writes orders, lines, parcels, parcel events; emits notifications |
| `prune` | `cron.pruneMinutes` (1440) | Deletes activity older than `cron.retentionDays` and read notifications older than it |

Both are switchable from Settings. `POST /api/cron?force=sync` bypasses the
interval, which is what the **run now** buttons use.

### Windows (development PC): the same tick with Task Scheduler

The VPS uses the crontab line above. On Windows there is no cron daemon, so the
same tick is `scripts/cron.ps1` driven by Task Scheduler:

```powershell
# 1. Run it once — proves the secret, the port and the job registry work.
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\cron.ps1
#    => [2026-12-14T10:22:00+06:00] cron 200 {"ok":true,"results":[...]}
#    A 401 means SYNC_SECRET in .env does not match the server.
#    502 means the job ran and failed — the body says why (e.g. store login).

# 2. Register it to tick every minute (the app skips jobs that are not due).
schtasks /Create /TN "PillJot cron" /SC MINUTE /MO 1 /TR "powershell -NoProfile -ExecutionPolicy Bypass -File F:\ytpeps-bot\scripts\cron.ps1" /F

# 3. Prove the task fires, then watch its log.
schtasks /Run /TN "PillJot cron"
type logs\cron.log

# 4. Inspect or remove it.
schtasks /Query /TN "PillJot cron" /V /FO LIST
schtasks /Delete /TN "PillJot cron" /F
```

Or in the GUI: Task Scheduler → Create Task → Triggers: Daily, repeat every 1
minute indefinitely → Actions: Start a program, `powershell.exe`, arguments
`-NoProfile -ExecutionPolicy Bypass -File F:\ytpeps-bot\scripts\cron.ps1`,
Start in `F:\ytpeps-bot` → tick "Run whether user is logged on or not".

To test a job without waiting for its interval, force it directly (read
`SYNC_SECRET` from `.env` first):

```powershell
$secret = (Select-String -Path .env -Pattern '^SYNC_SECRET=(.*)$').Matches[0].Groups[1].Value.Trim('"')
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3000/api/cron?force=sync -Headers @{ 'x-sync-secret' = $secret }
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3000/api/cron?force=prune -Headers @{ 'x-sync-secret' = $secret }
```

Each run also appears in **Settings → Sync runs** and under **Logs** with the
`cron` filter, which is the quickest way to confirm the scheduler is ticking
while the dev server is running.

Two details that matter when reading the code:

- **Product delisting is soft.** A product the store stops listing is marked
  `available = 0` and kept, so history still resolves names and the form can say
  "no longer sold" instead of "unknown SKU".
- **Tracking only exists after shipping.** The list endpoint carries no parcels, so
  tracking columns are only overwritten when the detail endpoint was actually
  fetched for that order.

---

## Data model (SQLite, WAL)

| Table | Holds |
|---|---|
| `products` | Catalogue mirror, `available` = 0 once delisted, `tiers` JSON of quantity prices |
| `orders` | Mirror of store orders + tracking/carrier/timestamps + `allowed_actions` |
| `order_items` | Lines per order (rewritten on each sync for that order) |
| `parcels`, `parcel_events` | Parcel rows and status events from the detail endpoint |
| `profiles` | The one store account; `password_enc` is AES-256-GCM, `deleted_at` = soft delete |
| `addresses` | Operator's own address book, used to fill the paste |
| `notifications` | Alerts shown on the dashboard and `/notifications` |
| `activity` | Append-only log rendered on `/logs` |
| `sync_runs` | One row per sync attempt (ok/failed + detail) |
| `settings` | Operator-editable configuration (whitelist in `src/lib/settings-schema.ts`) |
| `kv` | Token cache, order lease, idempotency fingerprints, cron last-run stamps |

`data/app.db` starts around 150 KB. WAL, `busy_timeout=5000` and
`foreign_keys=ON` are set once in `src/lib/db/index.ts`.

**Schema is created on boot.** `src/lib/db/migrate.ts` applies ordered,
idempotent steps recorded in `_migrations`, so a missing file is created and an
older file only receives what it lacks. `bun run db:push` remains for deliberate
schema tweaks during development, not for first run.

The file is `DATABASE_URL`, else `./data/dev.db` in development and
`./data/app.db` in production: a dev session cannot write the production file by
accident.

---

## Configuration

### Stored in the database, edited at `/settings`

| Key | Default | Effect |
|---|---|---|
| `ytpeps.baseUrl` | `https://ytpeps.com` | Scheme + host for every store call |
| `ytpeps.apiBase` | `/api/v1/customer` | Prefix for the customer API |
| `order.freightFee` | `85` | Freight charged below the threshold (display only — the store prices the order) |
| `order.freeShippingAt` | `600.01` | Subtotal at or above which freight shows as free |
| `order.exampleText` | the sample paste | Loaded by **Example** and shown as the placeholder |
| `cron.syncMinutes` | `60` | Sync interval |
| `cron.pruneMinutes` | `1440` | Prune interval |
| `cron.retentionDays` | `30` | Retention window for activity and read notifications |
| `cron.syncEnabled` / `cron.pruneEnabled` | `1` | `0` switches the job off for the automatic tick |
| `auth.loginPerMinute` | `10` | Login attempts per address per minute before the gate asks you to wait |

Anything not in `DEFAULTS` is ignored on save; numeric fields are validated
(`order.freightFee`, `order.freeShippingAt`) and values are capped at 20 000 chars.

### Environment — boot switches only

| Variable | Required | What happens without it |
|---|---|---|
| `DATABASE_URL` | no | Defaults to `./data/dev.db` in development and `./data/app.db` in production. A non-absolute path resolves to `./data/<basename>` |
| `APP_PASSWORD` | **yes in production** | Dev is open; production answers **503** until it is set |
| `AUTH_SECRET` | recommended | Falls back to `APP_PASSWORD` for signing the session cookie. Changing either signs everyone out |
| `CREDENTIALS_KEY` | **yes in production** | Encrypting/decrypting the store password throws; the order page warns before you try |
| `ALLOW_ORDERS` | no | Anything other than the exact string `true` means quote-only |
| `SYNC_SECRET` | **yes if you install cron** | `/api/cron` returns 401 for every request (fail-closed) |
| `PORT` | no | `3000` for `next start` and for `cron.sh` |
| `YTPEPS_EMAIL` / `YTPEPS_PASSWORD` | legacy | Undocumented fallback login used when no account is connected in Settings |

`.env.example` lists the set. Secrets belong in `.env` (git-ignored), never in
`next.config.mjs`.

---

## Local development

```bash
bun install                 # dependencies (bun 1.4.2, Node >= 20)
bun dev                     # http://localhost:3000 — creates data/dev.db on first boot
```

Checks:

```bash
bun run lint                # eslint (jsx-a11y, no-deprecated)
bunx tsc -p tsconfig.json --noEmit
bun run audit:dead          # knip: unused files/exports
bun run audit:rules         # ast-grep rules in tools/astgrep
bun run build               # production build + static copy into .next/standalone
```

Notes for Windows: run the dev server on `localhost:<port>` — Next 16 blocks its
dev client on other origins (including `127.0.0.1` and a dev tunnel) unless the
host is listed in `allowedDevOrigins`. See Troubleshooting.

---

## Deploying on a VPS (Debian/Ubuntu, systemd + Caddy)

Target: one small box, `/opt/pilljot`, a reverse proxy terminating TLS, one cron
line. The build is Next's `standalone` output (`next.config.mjs`), so the runtime
needs only `server.js`, `.next/static` and `node_modules` copied by the build.

### 1. Install the runtime

```bash
apt-get update && apt-get install -y curl git unzip
curl -fsSL https://bun.sh/install | bash          # or install Node 22 and use npm
```

### 2. Put the code on the box

```bash
useradd --system --create-home --home-dir /opt/pilljot pilljot
git clone <your repo> /opt/pilljot
cd /opt/pilljot
```

### 3. Write the environment file

```bash
cat > /opt/pilljot/.env <<'EOF'
DATABASE_URL=./data/app.db
APP_PASSWORD=<a long desk password>
AUTH_SECRET=<openssl rand -hex 32>
CREDENTIALS_KEY=<openssl rand -hex 32>
SYNC_SECRET=<openssl rand -hex 32>
ALLOW_ORDERS=false
PORT=3000
EOF
chmod 600 /opt/pilljot/.env
```

`ALLOW_ORDERS=false` first: you want a quote to succeed before a real order is
created. Change it to exactly `true` when you are ready.

### 4. Install, migrate, build

```bash
cd /opt/pilljot
bun install --frozen-lockfile
bun run build                    # .next/standalone/server.js + copied static
# the schema is created on first boot; db:push is only for deliberate changes
mkdir -p data
chown -R pilljot:pilljot /opt/pilljot
```

`bun run build` runs `next build` and then copies `.next/static` into
`.next/standalone/.next/static` with `node`'s `fs.cpSync`, so it works on both
Linux and Windows. If you serve static files from the proxy instead, drop that
step.

Two things about the output directory:

- `data/` is excluded from tracing (`outputFileTracingExcludes`), so the build
  never carries a database. The runtime creates `data/` on first boot.
- Next writes a **copy of `.env`** into `.next/standalone/`. Keep the real
  secrets in the systemd `EnvironmentFile` and, if you ever copy this folder to
  another machine, use `rsync -a --exclude .env ...`.

### 5. Run it under systemd

```ini
# /etc/systemd/system/pilljot.service
[Unit]
Description=PillJot order desk
After=network.target

[Service]
Type=simple
User=pilljot
WorkingDirectory=/opt/pilljot
EnvironmentFile=/opt/pilljot/.env
ExecStart=/usr/bin/node /opt/pilljot/.next/standalone/server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/opt/pilljot/data

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload
systemctl enable --now pilljot
systemctl status pilljot
curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/login   # 200
```

`ProtectSystem=strict` plus `ReadWritePaths=/opt/pilljot/data` keeps the SQLite
file writable and everything else read-only. Use the same `node` path the box
actually has (`command -v node`).

### 6. Put TLS in front

Caddy (simplest):

```
desk.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

nginx:

```nginx
server {
    server_name desk.example.com;
    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Point DNS at the box first: the login cookie is `Secure` in production, so the
desk **must** be reached over HTTPS or the login will not stick.

### 7. Install the cron tick

```bash
chmod +x /opt/pilljot/scripts/cron.sh
crontab -u pilljot -e
```

```cron
* * * * * /opt/pilljot/scripts/cron.sh >> /var/log/pilljot-cron.log 2>&1
```

```bash
touch /var/log/pilljot-cron.log && chown pilljot /var/log/pilljot-cron.log
tail -f /var/log/pilljot-cron.log      # "[timestamp] cron 200 {...}"
```

Without cron the desk still works; you simply stop receiving status and tracking
alerts, and `/settings` shows the jobs as due.

### 8. Nightly backups

```bash
cat > /etc/cron.d/pilljot-backup <<'EOF'
15 3 * * * pilljot cd /opt/pilljot && BACKUP_DIR=/var/backups/pilljot /usr/bin/node scripts/backup.mjs --keep 7 >> /var/log/pilljot-backup.log 2>&1
EOF
```

`scripts/backup.mjs` uses SQLite's online backup API, so it is safe while the app
is running; it prunes to the last 7 dumps and runs `integrity_check` on the copy.
Restore is: stop the service, move the dump over `data/app.db`, remove
`app.db-wal` / `app.db-shm`, start the service.

### 9. Upgrade

```bash
cd /opt/pilljot
git pull
bun install --frozen-lockfile
bun run db:push            # idempotent; adds new columns/tables
bun run build
systemctl restart pilljot
curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/login   # 200
```

---

## First-run checklist

1. Nothing to create: the database file and its schema are made on first boot.
2. Open `/settings`, **Store account → connect**: store email + password, then save.
3. Run **Store sync → run now** in Settings → Schedules. Watch for `6 products…`
   or an error in *Recent sync runs*.
4. Confirm `/orders/new` shows `N SKU loaded` and a paste prices correctly with
   **Quote only**.
5. Only then set `ALLOW_ORDERS=true` and restart; the footer flips from
   `quotes only` to `live orders`.
6. Install the crontab line so status and tracking alerts keep arriving.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `503 This desk has no password configured` | Production with no `APP_PASSWORD` | Set `APP_PASSWORD`, restart |
| Login succeeds but you land back on `/login` | Cookie is `Secure`; you are on plain HTTP | Serve the desk over HTTPS (proxy), or use `next dev` locally |
| Pages render but nothing is clickable in dev | Next 16 blocked the dev client on a non-localhost origin (`Blocked cross-origin request … /_next/hmr` in the dev log) | Add the host: `allowedDevOrigins: ['127.0.0.1', 'your-dev-tunnel.example.dev']` in `next.config.mjs`, restart |
| Submit bounces to `/login?next=/orders/new` on an open dev desk | `sessionAlive()` needs the `pj_auth` cookie, and an open desk never sets one | Set `APP_PASSWORD` in dev too, or log in through the gate |
| `CREDENTIALS_KEY is required in production` | Env missing after deploy | Set it, restart, reconnect the store account (a password sealed with another key cannot be opened) |
| `/api/cron` returns 401 | `SYNC_SECRET` unset or the header does not match | Set it in `.env`; `cron.sh` reads the same file |
| Order page says **Quote only** although `ALLOW_ORDERS` is set | The value must be exactly `true` — `TRUE`, `1`, `yes` do not count | Use `ALLOW_ORDERS=true` |
| `/orders/new` shows `0 SKU loaded` | No sync has succeeded (no account, or login rejected) | Connect the account, run sync, read *Recent sync runs* |
| `Too many attempts` on the login form | More than `auth.loginPerMinute` tries in a minute from one address | Wait a minute, or raise the limit in Settings → Security |

---

## Known issues

Verified against the current tree:

- **A password-less desk cannot submit an order.** With no `APP_PASSWORD` there is
  no `pj_auth` cookie, so the form parks the draft and redirects to `/login`. That
  is deliberate for a misconfigured deployment, but it also blocks the quote-only
  dev flow — set a password in development too.
- **No "test connection"** for the store URL, API path or account: a typo is only
  discovered when a quote or a sync fails.
- **Store-side address edits are mirrored, local ones are not pushed.** The
  address book is filled from the store; an address added locally is only used to
  fill the paste.
- **`products.tiers` is stored but not shown** — quantity-price tiers are mirrored
  and unused.
- **The standalone build writes a copy of `.env.production`** (and only that) into
  the output folder; `scripts/prepare-standalone.mjs` removes every other env file.
- **One instance.** The placement lease is SQLite + in-process; two instances on
  one file would need Postgres.

## Project layout

Routes are thin; a feature owns its components, its server actions and its
queries. `server/` is imported only by server code, `lib/` is framework-free.

```
src/
  app/                         routes only — read, compose, delegate
    page.tsx                   dashboard
    orders/page.tsx            orders feed → OrdersTable
    orders/new/page.tsx        paste form host
    logs/, notifications/      activity + alerts
    settings/                  settings page + form state
    api/cron/route.ts          the tick endpoint (x-sync-secret)
    api/health/route.ts        probe (session-gated)
    login/                     gate page
  features/
    orders/
      components/              orders-table, order-detail, bulk-order-form,
                               product-palette, parser-rules
      server/                  actions (placement), order-actions (cancel, detail),
                               repository (local-first writes + reads), queue, state
      lib/parser/              pure paste parser (shared client/server)
        config.ts              every field alias, unit word, Order keyword
        address.ts             block split + label:value parsing
        lines.ts               order lines, product match, suggestions
    settings/
      components/              config-form, cron-panel, settings-panels,
                               account-panel, address-book, icon-button
      server/                  actions (config, account, addresses), settings, state
      schema.ts                setting defaults + the form groups
    sync/server/               sync (products, addresses, orders, parcels),
                               cron (due jobs), job-actions
    dashboard/components/      kpi-tile, dashboard-panels
    store/                     client (store API), errors, server/profiles
    notifications/             server (queries, actions), components
    activity/                  server/queries, components/logs-table
    auth/                      server (session, rate limit, actions),
                               components/login-form, lib/client-session
  components/
    shell/                     app-shell, latest-event
    ui/                        dialog (Base UI), button, dropdown, tooltip, spinner
  config/                      env (the only reader of process.env), constants
  lib/                         db/, crypto, format, tones, async, use-now, tracking
  proxy.ts                     session gate for every route
scripts/                       cron.sh, backup.mjs, prepare-standalone.mjs
docs/                          architecture, decisions (ADRs), API notes, screenshots
```

## Decisions

Significant choices are recorded as ADRs in [docs/decisions](docs/decisions):
one decision per file, with context, the alternatives that lost, consequences and
the trigger that would reopen it. Start with
[0001 — feature-oriented structure](docs/decisions/0001-feature-oriented-structure.md).

The working protocol: classify reversibility first (a two-way door is decided at
~70% of the information), write the constraints before the options, pre-mortem the
leader, record the ADR with a revisit trigger.

## Scripts

| Command | What it does |
|---|---|
| `bun dev` / `bun run build` / `bun start` | Next dev / standalone build / `next start` |
| `bun run db:push` · `db:generate` · `db:studio` | drizzle-kit schema push, SQL generation, studio |
| `bun run lint` · `format` · `format:check` | ESLint, Prettier |
| `bun run audit:dead` · `audit:rules` | knip, ast-grep rules |
| `bun run backup` | Online SQLite backup into `data/backups` |

See [docs/architecture.md](docs/architecture.md) for the sizing and design
rationale and [docs/ytpeps-api.md](docs/ytpeps-api.md) for the reverse-engineered
store API.
