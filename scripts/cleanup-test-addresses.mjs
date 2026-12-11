/**
 * Deletes the throwaway addresses an end-to-end run created at the store.
 * Matches by name prefix, so it only ever touches what it was told to.
 *
 *   node scripts/cleanup-test-addresses.mjs "PillJot E2E"
 */
import Database from 'better-sqlite3';
import { createDecipheriv, scryptSync } from 'node:crypto';

const PREFIX = process.argv[2] ?? 'PillJot E2E';
const file = process.env.DATABASE_URL ?? './data/app.db';
const base = process.env.YTPEPS_BASE ?? 'https://ytpeps.com';
const api = process.env.YTPEPS_API ?? '/api/v1/customer';

const db = new Database(file, { readonly: true });
const row = db.prepare('select email, password_enc from profiles order by is_default desc, id limit 1').get();
db.close();
if (!row) {
  console.error('no profile to authenticate with');
  process.exit(1);
}

const key = scryptSync(process.env.CREDENTIALS_KEY ?? '', 'pilljot.credentials.v1', 32);
const [iv, tag, payload] = String(row.password_enc).split('.');
const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
decipher.setAuthTag(Buffer.from(tag, 'base64'));
const password = Buffer.concat([decipher.update(Buffer.from(payload, 'base64')), decipher.final()]).toString('utf8');

const call = async (path, init = {}) => {
  const res = await fetch(`${base}${api}${path}`, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path}: ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : null;
};

const login = await call('/auth/login', { method: 'POST', body: JSON.stringify({ email: row.email, password }) });
const auth = { authorization: `Bearer ${login.accessToken}` };

const addresses = await call('/addresses', { headers: auth });
const doomed = addresses.filter((a) => String(a.name ?? '').startsWith(PREFIX));

for (const a of doomed) {
  await call(`/addresses/${a.id}`, { method: 'DELETE', headers: auth });
  console.log(`deleted #${a.id} ${a.name} — ${a.street}, ${a.city}`);
}

const left = (await call('/addresses', { headers: auth })).filter((a) => String(a.name ?? '').startsWith(PREFIX));
console.log(JSON.stringify({ matched: doomed.length, remaining: left.length }));
process.exit(left.length === 0 ? 0 : 1);
