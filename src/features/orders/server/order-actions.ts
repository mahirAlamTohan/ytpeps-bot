'use server';

import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { getClient } from '@/features/store/client';
import { orderDetail, type OrderDetail } from '@/features/orders/server/repository';
import { logActivity } from '@/features/activity/server/activity';
import { notify } from '@/features/notifications/server/notifications';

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
    notify({
      kind: 'order',
      level: 'warning',
      title: `Order ${row.orderNo} cancelled`,
      detail: 'Cancelled from the desk before payment.',
      href: '/orders',
      orderNo: row.orderNo,
    });
    revalidatePath('/orders');
    revalidatePath('/');
    revalidatePath('/logs');
    revalidatePath('/notifications');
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
