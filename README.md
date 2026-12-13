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
| Orders | `/orders` | [orders.png](docs/screenshots/orders.png) |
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
| `/orders` | Last 500 mirrored orders: order no, placed date, profile, status, payment, recipient, line count + hover breakdown, total, tracking | Cancel button appears only for `pending` + `unpaid` |
| `/orders/new` | The paste form: intake pane, live priced ledger, saved-address insert, product palette (`Ctrl`/`Ctrl+/`), example paste, clear, submit | Submit is disabled until the address parses and every SKU resolves |
| `/logs` | Activity stream with kind filters and expandable detail + metadata | Server-rendered; no poller, no refresh button |
| `/notifications` | Alerts written by the sync (tracking, status, cancellation, new order, sync failure) with read state and filters | Bell badge in the header links here |
| `/settings` | Store URL + API path, freight rules, example paste, job switches, intervals, recent sync runs, crontab line, store account, address book | Everything except boot switches is stored in SQLite |
| `/login` | Password gate | Only shown when `APP_PASSWORD` is set |
| `POST /api/cron` | Runs whatever job is due (or `?force=sync` / `force=prune` / `force=all`) | Requires `x-sync-secret`; fails closed if `SYNC_SECRET` is unset |
| `GET /api/health` | Counts, last sync, whether ordering/gate/credentials are configured | Exempt from the session gate by design |

---

## How an order is placed

```
paste ──► parseBulkOrder()            src/lib/parse-order.mjs   (pure, no IO)
        ├─ split at the last "Order" line
        ├─ address: key : value, ~60 aliases per field
        └─ lines:   "<sku|name> <qty> [kit]", commas and "2 x SKU" also parse
              │
              ▼
        resolveItems() against products where available = 1
        ├─ unknown SKU  →  error, with "did you mean" from Levenshtein
        └─ delisted SKU →  "no longer sold by the store"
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

**Schema creation is manual.** The app adds two columns idempotently on boot but
does not create tables; a brand-new empty database fails at import with
`no such table: products`. Run `bun run db:push` before the first start.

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

Anything not in `DEFAULTS` is ignored on save; numeric fields are validated
(`order.freightFee`, `order.freeShippingAt`) and values are capped at 20 000 chars.

### Environment — boot switches only

| Variable | Required | What happens without it |
|---|---|---|
| `DATABASE_URL` | no | Defaults to `./data/app.db`. A non-absolute path resolves to `./data/<basename>` |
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
bun run db:push             # create/refresh tables in data/app.db
bun dev                     # http://localhost:3000
```

Checks:

```bash
bun run lint                # eslint (jsx-a11y, no-deprecated)
bunx tsc -p tsconfig.json --noEmit
bun run test                # parser + tracking suites (31 assertions)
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
bun run db:push                  # creates the tables — required on a fresh box
bun run build                    # .next/standalone/server.js + copied static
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
curl -s localhost:3000/api/health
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
curl -s localhost:3000/api/health
```

---

## First-run checklist

1. `bun run db:push` on a fresh database.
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
| `no such table: products` on boot | Fresh database, schema never created | `bun run db:push` |
| `CREDENTIALS_KEY is required in production` | Env missing after deploy | Set it, restart, reconnect the store account (a password sealed with another key cannot be opened) |
| `/api/cron` returns 401 | `SYNC_SECRET` unset or the header does not match | Set it in `.env`; `cron.sh` reads the same file |
| Order page says **Quote only** although `ALLOW_ORDERS` is set | The value must be exactly `true` — `TRUE`, `1`, `yes` do not count | Use `ALLOW_ORDERS=true` |
| `/orders/new` shows `0 SKU loaded` | No sync has succeeded (no account, or login rejected) | Connect the account, run sync, read *Recent sync runs* |
| `Average order` looks wrong | It is paid value ÷ all orders, cancelled included | Read it as a rough figure; see Known issues |

---

## Known issues

Verified against the current tree, not guesses:

- **`sessionAlive()` blocks submission on a password-less desk.** With no
  `APP_PASSWORD`, no `pj_auth` cookie exists, so every submit is redirected to
  `/login` — where the page itself says the desk is open. Dead end.
- **Out-of-stock lines are orderable.** The ledger marks them `out of stock` but
  still counts them in the subtotal and still enables submit; the store rejects or
  partially fulfils.
- **The `profile` column on `/orders` is always empty.** `orders.profile_id` and
  `orders.profile_label` are read but never written by the sync or the place path.
- **Parcels and parcel events are written but never shown.** `parcels` /
  `parcel_events` have no reader; `parcel_events` also stores only the first event
  set per parcel (the existence check is per parcel, not per event).
- **`products.tiers` and `addresses.store_id` / `synced_at` are dead columns.**
  Written or declared, never read.
- **Dashboard "Average order" divides paid value by all orders**, including
  cancelled ones.
- **`/api/health` is unauthenticated** and reports counts, whether the gate is on,
  whether ordering is enabled, and whether `CREDENTIALS_KEY` is set.
- **No rate limit on `/login`** beyond a 500 ms delay per attempt.
- **Recent sync runs print the raw JSON detail** (`{"products":6,…}`) in Settings.
- **No "test connection"** for the store URL, API path or account: a typo is only
  discovered when a quote fails.
- **`bun run seed` is broken** — it reads `data/products.json`, which does not
  exist. Ordering never needs it; the sync seeds the catalogue.
- **The standalone build writes a copy of `.env` into the output folder.** Check
  before you copy `.next/standalone` anywhere.
- **Cancel failures are silent in the UI** — they only reach `/logs`.

---

## Project layout

```
src/
  app/
    page.tsx                 dashboard
    orders/page.tsx          orders table + cancel
    orders/new/page.tsx      paste form host
    logs/, notifications/    activity + alerts
    settings/                page, actions, form state
    actions.ts               cancel, mark-read, run/toggle jobs
    bulk/actions.ts          the order pipeline (server action)
    api/cron/route.ts        the tick endpoint (x-sync-secret)
    api/health/route.ts      probe
    login/                   gate page + action
  components/               app shell, bulk form, ledger, panels, tables
  lib/
    parse-order.mjs          pure paste parser (shared client/server)
    sync.ts                  products, orders, parcels, notifications
    cron.ts                  due-job scheduler, prune
    order-queue.ts           placement lease + idempotency
    ytpeps/client.ts         store API client
    settings*.ts             DB-backed config + whitelist
    db/                      drizzle schema + sqlite bootstrap
  proxy.ts                   session gate for every route
scripts/                     cron.sh, backup.mjs, test suites
docs/                        architecture, reverse-engineered API notes, screenshots
```

## Scripts

| Command | What it does |
|---|---|
| `bun dev` / `bun run build` / `bun start` | Next dev / standalone build / `next start` |
| `bun run db:push` · `db:generate` · `db:studio` | drizzle-kit schema push, migration SQL, studio |
| `bun test` | Parser + tracking suites |
| `bun run lint` · `format` · `format:check` | ESLint, Prettier |
| `bun run audit:dead` · `audit:rules` | knip, ast-grep rules |
| `bun run backup` | Online SQLite backup into `data/backups` |

See [docs/architecture.md](docs/architecture.md) for the sizing and design
rationale and [docs/ytpeps-api.md](docs/ytpeps-api.md) for the reverse-engineered
store API.
