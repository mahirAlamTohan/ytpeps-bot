import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { kv } from '@/lib/db/schema';
import { getSetting } from '@/features/settings/server/settings';
import { LOGIN_PER_MINUTE_DEFAULT } from '@/config/constants';

/**
 * Fixed-window rate limit, stored in SQLite so it survives a restart and works
 * across the processes of a single-node deploy.
 *
 * Used for the login form: one address may try `auth.loginPerMinute` times per
 * minute (10 by default, editable in Settings).
 */

const WINDOW_MS = 60_000;

type Bucket = { count: number; windowStart: number };

export function loginLimitPerMinute(): number {
  const raw = Number(getSetting('auth.loginPerMinute'));
  return Number.isFinite(raw) && raw >= 1 ? Math.min(Math.floor(raw), 100) : LOGIN_PER_MINUTE_DEFAULT;
}

/** Returns the remaining attempts after this one, or a negative number when blocked. */
export function hitLoginLimit(key: string, limit = loginLimitPerMinute()): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const storageKey = `rate.login.${key}`;
  const row = db.select().from(kv).where(sql`${kv.key} = ${storageKey}`).get();

  let bucket: Bucket = { count: 0, windowStart: now };
  if (row) {
    try {
      const parsed = JSON.parse(row.value) as Bucket;
      if (Number.isFinite(parsed.windowStart) && now - parsed.windowStart < WINDOW_MS) bucket = parsed;
    } catch {
      // a corrupt bucket is treated as an expired one
    }
  }

  const next: Bucket = { count: bucket.count + 1, windowStart: bucket.windowStart };
  const at = new Date().toISOString();
  db.insert(kv)
    .values({ key: storageKey, value: JSON.stringify(next), updatedAt: at })
    .onConflictDoUpdate({ target: kv.key, set: { value: JSON.stringify(next), updatedAt: at } })
    .run();

  return { allowed: next.count <= limit, remaining: Math.max(0, limit - next.count) };
}
