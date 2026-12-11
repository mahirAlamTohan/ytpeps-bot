import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema';

const file = process.env.DATABASE_URL ?? './data/app.db';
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
  // No migration tool on a $10 box: columns are added here, idempotently.
  const columns = sqlite.prepare('pragma table_info(products)').all() as { name: string }[];
  if (!columns.some((c) => c.name === 'available')) {
    sqlite.exec('alter table products add column available integer not null default 1');
  }
  const profileColumns = sqlite.prepare('pragma table_info(profiles)').all() as { name: string }[];
  if (!profileColumns.some((c) => c.name === 'deleted_at')) {
    sqlite.exec('alter table profiles add column deleted_at text');
  }
  g.__sqlite = sqlite;
  g.__db = drizzle(sqlite, { schema });
}

if (!g.__db) throw new Error('database handle was not initialised');
export const db = g.__db;
