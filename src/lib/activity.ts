import { desc, gt, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { activity } from '@/lib/db/schema';

type ActivityKind = 'order' | 'order_failed' | 'config' | 'profile' | 'address' | 'sync' | 'cron' | 'auth';
type ActivityLevel = 'info' | 'success' | 'warning' | 'danger';

export type ActivityRow = {
  id: number;
  at: string;
  kind: string;
  level: string;
  title: string;
  detail: string | null;
  meta: string | null;
};

/**
 * Append one line to the activity stream. Never throws: a failed log must not
 * take down the action that produced it.
 */
export function logActivity(input: {
  kind: ActivityKind;
  title: string;
  level?: ActivityLevel;
  detail?: string;
  meta?: Record<string, unknown>;
}): void {
  try {
    db.insert(activity)
      .values({
        at: new Date().toISOString(),
        kind: input.kind,
        level: input.level ?? 'info',
        title: input.title.slice(0, 200),
        detail: input.detail?.slice(0, 2000) ?? null,
        meta: input.meta ? JSON.stringify(input.meta).slice(0, 4000) : null,
      })
      .run();
  } catch (err) {
    console.error('[activity] could not write log line:', err instanceof Error ? err.message : err);
  }
}

export function listActivity(limit = 200, kind?: string): ActivityRow[] {
  const q = db.select().from(activity);
  const rows = kind
    ? q.where(eq(activity.kind, kind)).orderBy(desc(activity.id)).limit(limit).all()
    : q.orderBy(desc(activity.id)).limit(limit).all();
  return rows;
}

/** Newer-than-id rows, oldest first — what the poller appends to the bottom. */
export function activitySince(cursor: number, limit = 100): ActivityRow[] {
  return db
    .select()
    .from(activity)
    .where(gt(activity.id, cursor))
    .orderBy(desc(activity.id))
    .limit(limit)
    .all()
    .reverse();
}
