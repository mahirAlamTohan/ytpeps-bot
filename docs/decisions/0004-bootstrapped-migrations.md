# ADR-0004 — The database bootstraps itself; dev and production are different files

- **Status:** accepted
- **Date:** 2026-12-14
- **Deciders:** operator + agent

## Context

A fresh checkout crashed on first import with `no such table: products`: the old
`db/index.ts` altered columns before the tables existed. Deployment required a
manual `db:push` step that was easy to forget, and `DATABASE_URL` defaulted to
`data/app.db` in development too — a dev session could write the production file.

## Decision

- `src/lib/db/migrate.ts` holds ordered, idempotent steps recorded in
  `_migrations`. Step 1 is the whole schema in `CREATE TABLE IF NOT EXISTS` form,
  so an existing file skips it; later steps add columns/indexes.
- `src/lib/db/index.ts` opens the file, sets pragmas, runs the migrator, and only
  then exposes drizzle. A missing file is created, not an error.
- `src/config/env.ts` chooses `./data/dev.db` in development and
  `./data/app.db` in production unless `DATABASE_URL` says otherwise.
- `db:push` remains for deliberate schema work, not for first run.

## Alternatives considered

- **drizzle-kit migrations at runtime.** Correct and heavier: requires generated
  SQL, a journal and a build step that ships the folder; the migrator also needs
  baseline handling for the existing database.
- **SQL migrations applied by hand on deploy.** Moves the failure to the operator
  at the worst moment (first request after a deploy).

## Consequences

- First boot on a new machine works with zero commands.
- Schema history is readable in one file and reviewable in git.
- Whoever adds a column must add a step; forgetting it is caught immediately by
  `tsc`/runtime rather than silently by SQLite.

## Revisit when

The app moves to Postgres (schema would come from a real migration tool), or a
second instance shares one database.
