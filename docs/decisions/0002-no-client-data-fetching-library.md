# ADR-0002 — No client data-fetching library

- **Status:** accepted
- **Date:** 2026-12-14
- **Deciders:** operator + agent

## Context

The request was to "do data fetching like professional codebases — react query,
optimistic updates, local-first". The app renders every page on the server from
SQLite (`dynamic = 'force-dynamic'`), and mutations are Server Actions that
revalidate paths.

## Decision

No TanStack Query / SWR. Instead:

- **Reads** happen in server components, straight from SQLite.
- **Writes** are Server Actions; they return a result object and call
  `revalidatePath`.
- **Optimism** lives where it is needed and nowhere else: cancelling an order
  updates the row immediately in local state and reverts on a failed result
  (`features/orders/components/orders-table.tsx`).
- **Local-first** is enforced at the write path: placing an order writes the
  order and its lines into SQLite before the sync could discover them.

## Alternatives considered

- **TanStack Query on the client.** Adds a second cache with its own staleness
  rules next to the RSC payload, a provider, and an API layer — for data that is
  already rendered by the server on every request. It would not make a single
  screen faster.
- **Hybrid (RSC initial data + query cache for polling).** The one place polling
  could help (live order status) is already covered by the cron sync and the
  page's own revalidation on navigation.

## Consequences

- One rendering model to reason about; no cache-invalidation bugs of the
  "server said X, client still believes Y" kind.
- If a screen ever needs live push (websocket) or offline editing, this decision
  is the one to reopen — it is a two-way door, cheap to add later behind a
  provider.

## Revisit when

A page needs sub-second live updates, or the app gains an offline mode.
