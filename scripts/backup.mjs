/**
 * Online SQLite backup — safe while the server is running.
 *
 * better-sqlite3's backup uses SQLite's own backup API, so a WAL append during
 * the copy cannot produce a torn file. Keeps the last N dumps.
 *
 *   node scripts/backup.mjs [--keep 7]
 *
 * Point BACKUP_DIR at somewhere outside the repo on the VPS.
 */
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const argKeep = process.argv.indexOf('--keep');
const keep = argKeep > -1 ? Number(process.argv[argKeep + 1]) || 7 : 7;

const source = process.env.DATABASE_URL ?? './data/app.db';
const resolved = path.isAbsolute(source) ? source : path.join(process.cwd(), 'data', path.basename(source));
const dir = process.env.BACKUP_DIR ?? path.join(path.dirname(resolved), 'backups');

if (!fs.existsSync(resolved)) {
  console.error(`no database at ${resolved}`);
  process.exit(1);
}

fs.mkdirSync(dir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const target = path.join(dir, `app-${stamp}.db`);

const db = new Database(resolved, { readonly: true, fileMustExist: true });
await db.backup(target);
db.close();

const size = fs.statSync(target).size;
console.log(`backup ${target} (${(size / 1024).toFixed(0)} KB)`);

// Prune oldest, keep `keep` newest.
const dumps = fs
  .readdirSync(dir)
  .filter((f) => f.startsWith('app-') && f.endsWith('.db'))
  .sort()
  .reverse();
for (const old of dumps.slice(keep)) {
  fs.unlinkSync(path.join(dir, old));
  console.log(`pruned ${old}`);
}

// Integrity check on the copy, not the live file.
const copy = new Database(target, { readonly: true });
const row = copy.pragma('integrity_check', { simple: true });
copy.close();
console.log(`integrity: ${row}`);
if (row !== 'ok') process.exit(1);
