# ADR-0001 — Organise the code by feature, not by file type

- **Status:** accepted
- **Date:** 2026-12-14
- **Deciders:** operator + agent

## Context

The code started as a flat `src/lib` + `src/components` layout. Every new screen
touched both directories, imports said nothing about ownership, and files grew
until `bulk-order-form.tsx` was 447 lines and `settings-panels.tsx` 395. Finding
"everything about orders" meant grepping.

## Decision

Move to feature folders with a fixed internal shape:

```
src/features/<feature>/
  components/     client + presentational components for that feature
  server/         server actions, queries, domain logic (never imported by clients)
  lib/            framework-free helpers (e.g. the paste parser)
  schema.ts       configuration or validation owned by the feature
```

Shared, cross-cutting code stays in `src/lib` (db, crypto, format, tones) and
`src/components` (shell, ui primitives). Routes in `src/app` stay thin: read,
compose, delegate.

Names are domain words (`orders`, `settings`, `store`), not technical ones
(`utils`, `helpers`, `misc`). A `server/` file may import from `lib/`; a
`components/` file may not import from `server/` except through an action.

## Alternatives considered

- **Keep the flat layout, split files only.** Cheaper now, but ownership stays
  invisible and the next feature recreates the problem.
- **Layer-first (`domain/`, `application/`, `infra/`).** Correct for a larger
  team with multiple entry points; here it would spread one feature across three
  trees and add ceremony without a second consumer.

## Consequences

- Imports state intent: `@/features/orders/server/repository`.
- `server/` and `components/` boundaries are greppable and enforceable later with
  an ESLint rule.
- One mechanical churn commit; every move verified by `tsc`, `eslint`, `knip` and
  `next build`.

## Revisit when

A second app (worker, CLI) needs the domain logic — at that point `server/` is
already extracted and can move into a package without re-sorting files.
