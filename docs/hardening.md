# Hardening notes

What this desk is trusted with: the store login (can move money by placing
orders), every recipient's name / address / phone, and the record of what was
ordered. Everything below assumes one operator on one VPS behind TLS, and
assumes anyone with the URL is hostile until they prove they have the password.

## Threat model, in one screen

| Boundary | Who can reach it | What stops them |
|---|---|---|
| Any page (`/`, `/orders`, `/settings`, …) | the internet | `src/proxy.ts` — session cookie signed with `AUTH_SECRET`; unset password in production = 503 |
| Server Actions (place order, save settings, mark read) | the internet | same gate; each action re-checks its input |
| `POST /api/cron` | the internet | `x-sync-secret`; **fails closed** when the secret is unset |
| `GET /api/logs` | the internet | session cookie only (it carries customer names) |
| `GET /api/health` | the internet | public by design; counts and `ok` only — no store URL, no error text |
| SQLite file | the process | file permissions; passwords AES-256-GCM with `CREDENTIALS_KEY` |
| The store API | the process | `ALLOW_ORDERS` gate; quotes are read-only |

## The abuse matrix

Every case below is executed, not imagined: `scripts/probe.mjs` for HTTP and
session behaviour, `scripts/test-parse.mjs` for hostile pastes, both wired into
`npm run check`.

### Gate and session

| Case | Expected |
|---|---|
| `GET /` with no cookie | 307 → `/login`, no order data in the body |
| `GET /api/logs` with no cookie | 307, body contains no `"rows"` |
| Cookie with a forged MAC | 307 |
| Cookie signed with a different key | 307 |
| Cookie older than 30 days | 307 |
| Valid cookie | 200, page renders |
| `?next=//evil.com` after login | lands on `/` (only same-site paths honoured) |
| `GET /login` | 200 and sets no cookie |
| Production without `APP_PASSWORD` | 503 on every page, `/login` explains why |

### Scheduler

| Case | Expected |
|---|---|
| No secret / empty secret / wrong secret | 401 |
| Secret in a differently-cased header | 200 (HTTP headers are case-insensitive) |
| `?force=../../etc/passwd` | ignored, still 200 |
| Malformed JSON body | not a 500 |
| Body never includes a stack trace or file path | true |

### HTTP surface

| Case | Expected |
|---|---|
| `/../package.json`, `/%2e%2e%2f…` | never served as a file |
| Unknown path | 404 |
| 6 kB query string | not a 500 |
| `PUT /api/logs` | 405 |
| `since=abc`, `since=-5`, `since=1e309`, `since=99999999999999999999` | 200 with rows, no crash |
| Response headers | `x-frame-options: DENY`, `nosniff`, `referrer-policy` |

### Hostile pastes (parser)

| Case | Expected |
|---|---|
| empty / whitespace-only / only `Order` | refusal with a helpful sentence |
| 100 kB blob | no throw, bounded time |
| NUL bytes, RTL override | accepted as text, no throw |
| `<script>alert(1)</script>`, `DROP TABLE` in the address | preserved verbatim as a string (React escapes on render) |
| qty `0`, `99999999999999`, `1e9` | rejected |
| qty `-3` | read as `3` — a dash is a separator, matching `RT30 - 5` |
| 200 duplicate lines | merged to one line, quantities summed |
| 10 kB "SKU" | rejected (identifiers are capped at 80 chars) |
| emoji / accents / CRLF / tabs | survive the round trip |

## Scenarios (states, not attacks)

`scripts/scenarios.mjs` runs these against a **copy** of the database, restoring
whatever it changes:

| Scenario | Expected |
|---|---|
| A store profile is deleted after it placed orders | the order stays listed and keeps the label recorded at placement |
| No profiles configured | the order page renders and says a store login is needed |
| Catalogue never synced | the order page renders and points at the sync |
| Store unreachable | sync reports failure, alert is `danger`, `/api/health` shows `lastSync.ok: false` |
| Two forced syncs at once | one runs, the other answers `already running` |
| Unknown notification kind in the DB | renders with the neutral tone, no page error |
| Settings write during a sync | succeeds inside the busy timeout (WAL) |

Browser-verified (not scriptable over HTTP):

| Scenario | Expected |
|---|---|
| Session expires while the order form is open | goes to `/login?next=/orders/new`, **no** error page, paste parked in `sessionStorage` and restored after sign-in |
| Double-click the primary action | the button is disabled while pending; one action runs |
| 150-character recipient name, 300-character product name | row clamps to two lines, full value on hover, page never scrolls sideways |
| `sessionStorage`/`localStorage` poisoned (`theme=nonsense`, `dismissed-event=abc`) | app renders, theme falls back, strip still shows |
| Notification filter with no matches | "Nothing in this filter." |

### Concurrency (verified against the live store)

| Case | Result |
|---|---|
| Two browsers submit different orders in the same second | two distinct orders, each containing only its own lines (no cart mixing) |
| Same paste submitted twice (same tab, page reloaded between) | second submit returns the first order number — nothing new bought |
| A placement that fails validation | no order, no orphan address (the rollback deletes the address it created) |
| Order placed, then cancelled from the desk | store returns `cancelled`, mirror updated, zero `pending`+`unpaid` left |

The cart is per account and the store's `POST /orders` consumes a single-use
quote token, so the queue is what keeps the *cart* (and any retry) from
belonging to the wrong customer.

### Bugs these scenarios found

- **A missing `CREDENTIALS_KEY` crashed the order action** — the throw escaped the
  Server Action and the error boundary replaced the page, losing the paste. Now
  the action catches everything and returns a sentence, `/orders/new` warns
  before you paste, and `/api/health` reports `credentials: missing`.
- **Session expiry mid-action produced "This page failed to render"** — the proxy
  answered a Server Action POST with a 307 to an HTML page, which React cannot
  follow. Actions now get `401 application/json`, and the form checks the
  non-secret `pj_auth` marker first, parks the paste and routes to `/login`.
- **Deleting a profile erased its name from past orders** — the page re-derived
  the label instead of using the one stored with the order.

## Colour contract

One module owns this (`src/lib/tones.ts`); every surface imports it, so a new
order cannot be blue on the dashboard and green on `/notifications`.

| What happened | Kind | Colour |
|---|---|---|
| New order landed | `order` | green (success) |
| Tracking number appeared | `tracking` | blue (primary) |
| The store cancelled an order | `rejected` | red (danger) |
| Sync failed | `sync` | red (danger) |
| Status moved (packed, shipped) | `status` | neutral (front-100) |
| Anything else | `system` | neutral |

Activity-log rows are coloured by **severity**, not by topic: success = green,
danger = red, warning = amber, everything else plain text. A successful sync is
not allowed to wear the same red as a failed one.

Order status pills keep their lifecycle colours: `pending` amber, `packed` blue,
`shipped` green, `received` green, `cancelled` red.

## Known limits (accepted, on purpose)

- **One password, no usernames.** This is a single-operator desk, not a SaaS.
  Rotating `APP_PASSWORD` or `AUTH_SECRET` signs everyone out.
- **No per-IP login throttle.** A 500 ms stall and an HMAC comparison slow blind
  guessing; put fail2ban or Cloudflare in front if the URL is public.
- **No CSP.** The theme is applied by an inline script before paint, and Next
  injects its own runtime; `X-Frame-Options`, `nosniff` and a strict
  `referrer-policy` cover the realistic risks for a one-page desk.
- **Cron lock is in-process.** Two app processes on the same database could both
  run the sync. Run one process (the systemd unit does).
- **The store API is the source of truth.** If it changes shape, sync fails
  loudly (activity + notification) rather than silently mirroring nothing.
