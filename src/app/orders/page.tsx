export const dynamic = 'force-dynamic';

import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { listOrders } from '@/features/orders/server/repository';
import { OrdersTable, type OrderRow } from '@/features/orders/components/orders-table';

export default function OrdersPage() {
  // Bounded read: the table is the working set, not the archive.
  const { rows, itemsByOrder } = listOrders(500);
  const total =
    db
      .select({ n: sql<number>`count(*)` })
      .from(orders)
      .get()?.n ?? rows.length;

  const data: OrderRow[] = rows.map((o) => {
    const lines = itemsByOrder.get(o.id) ?? [];
    return {
      id: o.id,
      orderNo: o.orderNo,
      status: o.status,
      paymentStatus: o.paymentStatus,
      createdAtApi: o.createdAtApi,
      profileLabel: o.profileLabel,
      recipientName: o.recipientName,
      total: o.total,
      trackingNo: o.trackingNo,
      carrier: o.carrier,
      lineCount: lines.length,
      units: lines.reduce((sum, l) => sum + l.quantity, 0),
      lines: lines.map((l) => ({ sku: l.sku, name: l.name, quantity: l.quantity, lineTotal: l.lineTotal })),
    };
  });

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Orders</h1>
          <p className="mt-1 max-w-[720px] text-[12px] text-front-200">
            Every order the store has returned, with its lines, recipient and tracking. Open a row for the address,
            line items and parcel events. Payment happens on ytpeps.com.
          </p>
        </div>
      </div>

      <OrdersTable rows={data} total={total} />
    </main>
  );
}
