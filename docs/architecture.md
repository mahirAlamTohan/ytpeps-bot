# Architecture

What the code does today, and why it is shaped this way. Nothing here is a plan.

## Shape: one process, one file

```
browser ──────► proxy.ts (session gate) ──► RSC pages ──► server actions ──┐
                                   │                                       │
cron (curl) ──► /api/cron ─────────┴──────────────► lib/sync.ts ───────────┤
                                                                          ▼
                                                     better-sqlite3  data/{dev,app}.db
                                                                          │
                                                     ytpeps.com customer API (fetch)
```

One Next process serves the UI, the server actions and the two API routes; one
SQLite file holds the mirror. A $10 VPS runs it comfortably, and there is no
second service to deploy, monitor or keep in sync.

## Layers

| Layer | Lives in | Rule |
|---|---|---|
| Boot config | `src/config/env.ts`, `src/config/constants.ts` | The only place `process.env` is read. Everything else imports `env`. |
| Operator config | `settings` table + `src/lib/settings-schema.ts` | Editable at `/settings`; `DEFAULTS` is the whitelist. |
| Persistence | `src/lib/db/*` | Schema (drizzle) + ordered bootstrap migrations + one handle per process. |
| Store client | `src/lib/ytpeps/client.ts` | Typed fetch wrapper, token cache in `kv`, 20 s timeout, one retry on 401. |
| Domain | `src/features/*/server/*`, `src/lib/*` | Plain functions over the DB; no React, no HTTP. |
| UI | `src/app/**` (thin routes), `src/features/*/components`, `src/components/{shell,ui}` | Server components read the DB directly; client components own interaction state. |

The parser (`src/features/orders/lib/parser/`) is deliberately pure TypeScript and imported by both
the browser form and the server action, so the preview and the executed order
cannot disagree.

## Request path

1. `src/proxy.ts` runs on every request except `/login` and `/api/cron`.
   - No `APP_PASSWORD` in development → open.
   - No `APP_PASSWORD` in production → **503**, never an open desk.
   - Valid `pj_session` cookie → through. Otherwise a redirect to `/login?next=…`,
     except Server Action POSTs, which get a JSON 401 so the client can react.
2. Pages are server components with `dynamic = 'force-dynamic'` — they read
   SQLite on every request; there is no cache to invalidate.
3. Mutations are Server Actions. They revalidate the paths they touched.

`/api/health` is behind the same gate: it reports counts and configuration, so it
is not public. `/api/cron` authenticates with `x-sync-secret` and fails closed
when `SYNC_SECRET` is missing.

## Order placement (local-first)

```
paste → parseBulkOrder (pure)
      → resolveItems against products where available = 1
      → stock guard (out of stock / qty > stock is refused before the store)
      → withOrderQueue (SQLite lease: 120 s stale, 20 s heartbeat, 30 s wait)
      → YtpepsClient: reuse/create address → clear cart → fill cart (6 parallel)
      → POST /order-quotes (authoritative prices + single-use token)
      → POST /orders
      → savePlacedOrder()  ← the order is written locally immediately
      → saveAddressFromStore(), markUsed(), logActivity()
```

`savePlacedOrder` is what makes the desk local-first: the row exists before the
next sync could have discovered it, and it records `profile_id` / `profile_label`
— the only place that attribution exists, because the store does not know about
profiles.

Idempotency is a 15-minute window keyed by `sha256(profile + ship-to + lines)`,
stored in `kv`, so a double submit returns the existing order number.

Failure after the store was touched reverses what we did: the created address is
deleted, the cart is cleared, the failure is logged and mapped to an operator
sentence. Nothing is left half-done at the store.

## Sync

`runSync()` is called by `/api/cron` when the `sync` job is due, and by the
**run now** buttons.

1. `GET /products` → upsert; products the store stopped listing become
   `available = 0` (kept for history, hidden from the picker).
2. `GET /addresses` → upsert into `addresses` keyed by `store_id`.
3. `GET /orders?page=n` → upsert; `GET /orders/{id}` only for orders that are new
   or whose status moved, because only the detail endpoint carries parcels.
4. Parcel events are appended by natural key (`type|occurredAt|toStatus`), so a
   re-sync is a no-op and a new event is not lost.
5. Changes become notifications: status moves, tracking appearing, store-side
   cancellation, first-sync import (batched when it would otherwise be one alert
   per historical order).

The jobs are scheduled by one system crontab line that ticks every minute;
`src/lib/cron.ts` decides what is due from the intervals stored in `settings`.
That keeps cadence editable in the UI and survives deploys, which an in-process
timer does not.

## Database

- File: `DATABASE_URL`, else `./data/dev.db` (development) or `./data/app.db`
  (production). The two never share a file by accident.
- Pragmas: WAL, `synchronous=NORMAL`, `busy_timeout=5000`, `foreign_keys=ON`.
- Schema: drizzle definitions in `src/lib/db/schema.ts`.
- Bootstrapping: `src/lib/db/migrate.ts` applies ordered, idempotent steps recorded
  in `_migrations`. A missing file is created, not an error; an existing file from
  an older build simply skips what it already has.
- Backups: `scripts/backup.mjs` uses SQLite's online backup API and runs
  `integrity_check` on the copy.

## Why not X

- **No background worker.** The workload is a few HTTP calls per hour. A second
  process would need its own copy of the store client, credentials and an IPC
  contract, for no capability.
- **No client data-fetching library.** Pages are server-rendered from SQLite, so
  there is no waterfall to cache or dedupe. Where a client needs optimism
  (cancelling an order), it is local state plus a Server Action result — see
  `features/orders/components/orders-table.tsx`. Adding a query cache would duplicate what the RSC payload
  already is.
- **No per-action auth check.** `proxy.ts` covers every route and every Server
  Action POST; `/api/cron` has its own secret. A second check in each action would
  be ceremony, not defence.
- **No migration generator at runtime.** The bootstrap steps are explicit SQL in
  one file, versioned in git and applied in order. Deterministic on a box with no
  build tooling.

## Known limits

- Single instance only: the SQLite lease serialises placements in one process; two
  instances against one file would need Postgres.
- The mirror is only as fresh as the last sync; the UI says so rather than
  pretending to be live.
- Store credentials are one account, sealed with `CREDENTIALS_KEY`. Rotating that
  key invalidates saved logins (the UI says so and refuses to guess).

## Repository layout

Feature folders (`src/features/<feature>/{components,server,lib}`) with thin
routes in `src/app`; the full tree and the reasoning are in the README and
[decisions/0001](decisions/0001-feature-oriented-structure.md).
