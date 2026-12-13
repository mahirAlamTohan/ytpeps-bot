import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { kv } from '@/lib/db/schema';
import { ORDER_IDEMPOTENCY_MS, ORDER_LOCK } from '@/config/constants';

/**
 * One order at a time, desk-wide.
 *
 * The store keeps a cart per account and hands out single-use quote tokens, so
 * two orders interleaving is not a cosmetic problem: each one clears the cart
 * and re-fills it. Serialise them.
 *
 * A SQLite lease — not a promise chain. A chain that waits on a request whose
 * client disconnected never settles, and every later order queues behind a
 * ghost. A lease has a clock: if the holder dies, the next order takes over
 * after STALE_MS, and a run that legitimately takes longer keeps refreshing it.
 */
const LOCK_KEY = 'order.lock';
const { staleMs: STALE_MS, waitMs: WAIT_MS, refreshMs: REFRESH_MS } = ORDER_LOCK;

const now = () => new Date().toISOString();

/** Take the lease only if it is free, or if its holder has gone quiet. */
function tryAcquire(): boolean {
  const at = now();
  const stale = new Date(Date.now() - STALE_MS).toISOString();

  const taken = db
    .update(kv)
    .set({ value: at, updatedAt: at })
    .where(sql`${kv.key} = ${LOCK_KEY} AND ${kv.value} < ${stale}`)
    .run();
  if (taken.changes > 0) return true;

  const existing = db.select().from(kv).where(eq(kv.key, LOCK_KEY)).get();
  if (existing) return false;

  return db.insert(kv).values({ key: LOCK_KEY, value: at, updatedAt: at }).onConflictDoNothing().run().changes > 0;
}

function touch(): void {
  const at = now();
  db.update(kv).set({ value: at, updatedAt: at }).where(eq(kv.key, LOCK_KEY)).run();
}

function release(): void {
  db.delete(kv).where(eq(kv.key, LOCK_KEY)).run();
}

export async function withOrderQueue<T>(fn: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  while (!tryAcquire()) {
    if (Date.now() > deadline) {
      throw new Error(
        'Another order is being placed right now (or one got stuck). Wait a moment, then submit again — nothing was created.',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  // Keep the lease alive for long placements: a stale takeover mid-run would be
  // worse than waiting.
  const heartbeat = setInterval(touch, REFRESH_MS);
  try {
    return await fn();
  } finally {
    clearInterval(heartbeat);
    release();
  }
}

/* ---------------------------------------------------------------- dedupe -- */

const IDEMPOTENCY_KEY = 'order.idem';
const IDEMPOTENCY_MS = ORDER_IDEMPOTENCY_MS;

/**
 * A double click, a retry after a timeout, two tabs on the same paste — all
 * arrive with the same fingerprint. Remember the order number for a while so
 * the second submit returns it instead of buying the same thing twice.
 */
export function rememberOrder(fingerprint: string, orderNo: number | string): void {
  const value = JSON.stringify({ orderNo, at: now() });
  db.insert(kv)
    .values({ key: `${IDEMPOTENCY_KEY}.${fingerprint}`, value, updatedAt: now() })
    .onConflictDoUpdate({ target: kv.key, set: { value, updatedAt: now() } })
    .run();
}

export function recallOrder(fingerprint: string): string | null {
  const row = db
    .select()
    .from(kv)
    .where(eq(kv.key, `${IDEMPOTENCY_KEY}.${fingerprint}`))
    .get();
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value) as { orderNo: string | number; at: string };
    if (Date.now() - new Date(parsed.at).getTime() > IDEMPOTENCY_MS) return null;
    return String(parsed.orderNo);
  } catch {
    return null;
  }
}
