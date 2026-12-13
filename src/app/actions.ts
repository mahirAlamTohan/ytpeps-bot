'use server';

import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { markAllRead, markRead } from '@/lib/notifications';
import { runDueJobs, setJobEnabled } from '@/lib/cron';
import { db } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { getClient } from '@/lib/ytpeps/client';
import { orderDetail, type OrderDetail } from '@/lib/orders';
import { logActivity } from '@/lib/activity';

/** "Mark all read" on the dashboard events panel, /notifications and the bell. */
export async function markAllReadAction(): Promise<void> {
  markAllRead();
  revalidatePath('/', 'layout'); // the bell lives in the root layout
  revalidatePath('/logs');
  revalidatePath('/notifications');
}

/** One row on /notifications. */
export async function markReadAction(formData: FormData): Promise<void> {
  const raw = formData.get('id');
  const id = typeof raw === 'string' ? Number(raw) : Number.NaN;
  if (!Number.isInteger(id)) return;
  markRead(id);
  revalidatePath('/notifications');
  revalidatePath('/', 'layout');
}

/** "Run now" in Settings → Schedules — force a single job past its interval. */
export async function runJobAction(formData: FormData): Promise<void> {
  const raw = formData.get('job');
  const id = typeof raw === 'string' ? raw : '';
  if (id !== 'sync' && id !== 'prune') return;
  await runDueJobs([id]);
  revalidatePath('/settings');
  revalidatePath('/');
  revalidatePath('/logs');
}

/** On/off switch in Settings → Schedules — a disabled job is skipped by the tick. */
export async function toggleJobAction(formData: FormData): Promise<void> {
  const rawJob = formData.get('job');
  const job = typeof rawJob === 'string' ? rawJob : '';
  const enabled = formData.get('enabled') === '1';
  if (job !== 'sync' && job !== 'prune') return;
  setJobEnabled(job, enabled);
  revalidatePath('/settings');
}

/**
 * Cancel an order at the store — the one irreversible action on the desk, so the
 * guard lives here as well as in the button: pending and unpaid only.
 *
 * Returns a result instead of throwing so the client can show what happened; a
 * silent failure was indistinguishable from a successful cancel.
 */
export async function cancelOrder(orderId: number): Promise<{ ok: boolean; message: string }> {
  if (!Number.isInteger(orderId)) return { ok: false, message: 'Unknown order.' };

  const row = db.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!row) return { ok: false, message: 'That order is not in the mirror.' };
  if (row.status !== 'pending' || row.paymentStatus !== 'unpaid') {
    return { ok: false, message: 'Only a pending, unpaid order can be cancelled from here.' };
  }

  const api = getClient();
  try {
    const updated = await api.cancelOrder(orderId, 'Cancelled from the order desk', row.updatedAtApi ?? '');
    db.update(orders)
      .set({
        status: updated.status,
        cancelledAt: updated.cancelledAt ?? new Date().toISOString(),
        updatedAtApi: updated.updatedAt,
        allowedActions: JSON.stringify(updated.allowedActions ?? []),
        syncedAt: new Date().toISOString(),
      })
      .where(eq(orders.id, orderId))
      .run();
    logActivity({
      kind: 'order',
      level: 'warning',
      title: `Order ${row.orderNo} cancelled`,
      detail: 'Cancelled from the desk. The store stopped it before payment.',
      meta: { orderNo: row.orderNo },
    });
    revalidatePath('/orders');
    revalidatePath('/');
    revalidatePath('/logs');
    return { ok: true, message: `Order ${row.orderNo} cancelled.` };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logActivity({
      kind: 'order_failed',
      level: 'danger',
      title: `Could not cancel ${row.orderNo}`,
      detail: message,
    });
    return { ok: false, message: `Could not cancel: ${message}` };
  }
}

/** Everything the order detail dialog shows, fetched on open. */
export async function loadOrderDetail(orderId: number): Promise<OrderDetail | null> {
  if (!Number.isInteger(orderId)) return null;
  return orderDetail(orderId);
}
