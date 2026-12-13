# Architecture and sizing

## The shape: one app, not a monorepo

```
browser ──────────►│  next.js app router        │───► ytpeps.com API
cron (curl) ──────►│  + server actions + sqlite │
                   └────────────────────────────┘
```

One Node process serves the UI, the server actions and the API routes; one SQLite
file holds the mirror. Nothing needs a second service, so nothing needs a second
deployment.

Why not split it up:

- A separate worker would need its own copy of the store client, its own
  credentials and an IPC contract, for a workload of ~6 syncs an hour.
- Next's server actions already give a typed bridge from a form to the database.
  Another service adds a hop without adding a capability.
- One process fits a 1 GB / $10 VPS with room for the OS. Split only when a
  component needs its own memory profile (a browser, heavy PDF work), or when you
  need two instances — at which point SQLite becomes Postgres.

## Cron: system cron, not `node-cron`

`node-cron` inside the app double-fires when Next runs more than one worker, and
dies silently on a deploy. Instead there is **one** crontab line that ticks every
minute; the app decides which job is due from the intervals stored in SQLite
(`cron.syncMinutes`, `cron.pruneMinutes`), so cadence is editable in the UI:

```
* * * * * /opt/pilljot/scripts/cron.sh >> /var/log/pilljot-cron.log 2>&1
```

`scripts/cron.sh` sources the app's `.env` itself and posts to `/api/cron`, which
returns 200 whether a job ran or nothing was due, and 502 if a job failed — so the
log line always tells you what happened. The sync is what turns a store-side
change into a notification.

The default interval is 60 minutes (`cron.syncMinutes`, editable in Settings):
statuses move on the order of hours, and the order-detail endpoint is the
expensive one. A run stamps its slot before it starts, so a failure waits out the
interval rather than re-alerting every minute.

## SQLite: how much can it hold

- 281 TB per database, 64-bit rowids, 2000 columns per table.
- One writer at a time, many readers — with `journal_mode=WAL`,
  `busy_timeout=5000` and `foreign_keys=ON` (set in `src/lib/db/index.ts`), a
  single-process app never notices.
- Realistic figures: tens of thousands of writes/second in a transaction,
  100k+ reads/second, tens of millions of rows within a couple of GB.
- This workload is 144 products, a few hundred orders a year, one activity row per
  action. Disk runs out long before SQLite does.

## Behaviour worth knowing

- **Money never moves here.** Payment stays on ytpeps.com; this app creates
  pending orders and quotes. `ALLOW_ORDERS` is the hard gate.
- **`ALLOW_ORDERS`** is the hard gate: unless it is exactly `true`, an order is
  quoted against the live store and then discarded — no address, no cart, no order.
- **Tracking only exists after shipping.** `pending/unpaid` has no parcels;
  `packed` has `trackingNo: null`; `shipped` carries the number. Only
  `GET /orders/{id}` returns parcels, so the sync fetches details only for orders
  whose status moved.
- **Cancelled orders stay.** History is never deleted, only annotated.
- **Activity is append-only.** `/logs` reads it; trimming is a one-line `DELETE`.

## Footprint

- Idle RSS: ~70–90 MB (Next + better-sqlite3).
- Disk: `data/app.db` starts at ~150 KB; the build is ~40 MB in `.next`.
- No Chromium, no Redis, no queue, no background timers inside the process.
