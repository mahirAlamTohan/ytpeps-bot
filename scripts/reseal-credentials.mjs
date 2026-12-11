/**
 * One-shot migration: re-seal every stored store password from the development
 * fallback key to the CREDENTIALS_KEY in .env (generating one if missing).
 *
 * Prints only counts and booleans — never a password, never a key.
 *
 *   node scripts/reseal-credentials.mjs
 */
import Database from 'better-sqlite3';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const SALT = 'pilljot.credentials.v1';
const DEV_SECRET = 'pilljot-dev-key-not-secret';

const file = process.env.DATABASE_URL ?? './data/app.db';
const db = new Database(file);

const keyOf = (secret) => scryptSync(secret, SALT, 32);

const open = (sealed, secret) => {
  const [iv, tag, payload] = sealed.split('.');
  if (!iv || !tag || !payload) throw new Error('malformed secret');
  const decipher = createDecipheriv('aes-256-gcm', keyOf(secret), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(payload, 'base64')), decipher.final()]).toString('utf8');
};

const seal = (plain, secret) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(secret), iv);
  const payload = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), payload.toString('base64')].join('.');
};

/* --------------------------------------------------------- the new key --- */
const envPath = '.env';
let env = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
let target = /^CREDENTIALS_KEY=(.+)$/m.exec(env)?.[1]?.trim() ?? '';
let generated = false;
if (!target || target.length < 16) {
  target = randomBytes(24).toString('base64url');
  generated = true;
  env = /^CREDENTIALS_KEY=/m.test(env)
    ? env.replace(/^CREDENTIALS_KEY=.*$/m, `CREDENTIALS_KEY=${target}`)
    : `${env.trimEnd()}\n\n# key for AES-256-GCM sealing of store passwords\nCREDENTIALS_KEY=${target}\n`;
  writeFileSync(envPath, env, 'utf8');
}

/* ------------------------------------------------------------- migrate --- */
const rows = db.prepare('select id, email, password_enc from profiles').all();
let migrated = 0;
let already = 0;
let failed = 0;

for (const row of rows) {
  // Already sealed with the target key? Nothing to do.
  try {
    open(row.password_enc, target);
    already++;
    continue;
  } catch {
    /* fall through to migration */
  }
  try {
    const plain = open(row.password_enc, DEV_SECRET);
    db.prepare('update profiles set password_enc=?, updated_at=? where id=?').run(
      seal(plain, target),
      new Date().toISOString(),
      row.id,
    );
    migrated++;
  } catch {
    failed++;
  }
}

// Verify every row now opens with the env key, without printing anything.
let verified = 0;
for (const row of db.prepare('select password_enc from profiles').all()) {
  try {
    open(row.password_enc, target);
    verified++;
  } catch {
    /* counted below */
  }
}

console.log(
  JSON.stringify({
    key: generated ? 'generated into .env' : 'reused from .env',
    profiles: rows.length,
    migrated,
    already,
    failed,
    verified,
  }),
);

db.close();
process.exit(failed === 0 && verified === rows.length ? 0 : 1);
