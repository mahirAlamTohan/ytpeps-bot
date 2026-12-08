<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:project-notes -->

## Project notes (human-authored, safe to edit)

- **Never import `src/lib/settings.ts` (or anything under `src/lib/db`) from a
  client component.** It pulls `better-sqlite3` → `fs` → into the browser bundle,
  which Turbopack reports as `Can't resolve 'fs'` / `Couldn't resolve 'null'` and
  which silently kills hydration. Shared, database-free config lives in
  `src/lib/settings-schema.ts`; import that instead.
- **`allowedDevOrigins`** in `next.config.mjs` must list `127.0.0.1`, `localhost`
  and the LAN IP, otherwise dev blocks `/_next/hmr` as cross-origin and every
  client component appears dead (clicks do nothing, no console error).
- Server actions must be `async` even when they don't await — `require-await` is
  off for that reason.
- Activity logging goes through `logActivity()` in `src/lib/activity.ts`; it is
  best-effort and must never throw into an action.

<!-- END:project-notes -->
