import { desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { notifications } from '@/lib/db/schema';

export type NotificationKind = 'tracking' | 'rejected' | 'order' | 'status' | 'sync' | 'system';
export type NotificationLevel = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export type Notification = {
  id: number;
  at: string;
  kind: string;
  level: string;
  title: string;
  detail: string | null;
  href: string | null;
  orderNo: string | null;
  readAt: string | null;
};

/**
 * The colour of an alert is decided by what happened, not by the caller:
 * order → success, tracking → info, cancel → danger, everything else neutral.
 * A caller may still override `level`, but then it owns the mismatch.
 */
const LEVEL_BY_KIND: Record<NotificationKind, NotificationLevel> = {
  tracking: 'info',
  order: 'success',
  rejected: 'danger',
  sync: 'danger',
  status: 'neutral',
  system: 'neutral',
};

/** Best effort — an alert must never break the job that produced it. */
export function notify(input: {
  kind: NotificationKind;
  title: string;
  level?: NotificationLevel;
  detail?: string;
  href?: string;
  orderNo?: string;
}): void {
  try {
    db.insert(notifications)
      .values({
        at: new Date().toISOString(),
        kind: input.kind,
        level: input.level ?? LEVEL_BY_KIND[input.kind],
        title: input.title.slice(0, 200),
        detail: input.detail?.slice(0, 1000) ?? null,
        href: input.href ?? null,
        orderNo: input.orderNo ?? null,
      })
      .run();
  } catch (err) {
    console.error('[notify] could not write notification:', err instanceof Error ? err.message : err);
  }
}

export function listNotifications(limit = 50): Notification[] {
  return db.select().from(notifications).orderBy(desc(notifications.id)).limit(limit).all();
}

export function unreadCount(): number {
  return (
    db
      .select({ n: sql<number>`count(*)` })
      .from(notifications)
      .where(isNull(notifications.readAt))
      .get()?.n ?? 0
  );
}

export function latestNotificationId(): number {
  return (
    db
      .select({ id: sql<number>`coalesce(max(${notifications.id}), 0)` })
      .from(notifications)
      .get()?.id ?? 0
  );
}

export function markAllRead(): number {
  return db.update(notifications).set({ readAt: new Date().toISOString() }).where(isNull(notifications.readAt)).run()
    .changes;
}

export function pruneNotifications(days: number): number {
  const cutoff = new Date(Date.now() - Math.max(1, days) * 86_400_000).toISOString();
  return db
    .delete(notifications)
    .where(sql`${notifications.at} < ${cutoff} AND ${notifications.readAt} IS NOT NULL`)
    .run().changes;
}

export function markRead(id: number): void {
  db.update(notifications).set({ readAt: new Date().toISOString() }).where(eq(notifications.id, id)).run();
}
