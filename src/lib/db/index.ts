import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { bootWarnings, env } from '@/config/env';
import { migrate } from './migrate';
import * as schema from './schema';

/**
 * One SQLite handle per process, created (and migrated) on first import.
 *
 * The file is `DATABASE_URL`, else ./data/dev.db in development and
 * ./data/app.db in production — a development session can never write to the
 * production file by accident. A missing file is created and migrated, not an
 * error.
 */
const file = env.databaseUrl;
// Keep the path statically scoped to ./data so the bundler does not trace the
// whole project into the server output.
const resolved = path.isAbsolute(file) ? file : path.join(process.cwd(), 'data', path.basename(file));

type Global = typeof globalThis & {
  __sqlite?: Database.Database;
  __db?: BetterSQLite3Database<typeof schema>;
};

const g = globalThis as Global;

if (!g.__sqlite) {
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const sqlite = new Database(resolved);
  // The four pragmas that matter: WAL for readers during writes, NORMAL sync for
  // speed, a busy timeout so concurrent writers queue instead of throwing, and
  // foreign keys ON (off by default in SQLite).
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('foreign_keys = ON');

  const { applied } = migrate(sqlite);
  if (applied.length) console.warn(`[db] ${resolved} — applied ${applied.join(', ')}`);
  for (const warning of bootWarnings()) console.warn(`[env] ${warning}`);

  g.__sqlite = sqlite;
  g.__db = drizzle(sqlite, { schema });
}

if (!g.__db) throw new Error('database handle was not initialised');
export const db = g.__db;
