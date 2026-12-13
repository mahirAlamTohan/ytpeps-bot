import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { addresses, orderItems, orders, parcelEvents, parcels } from '@/lib/db/schema';
import { extractTracking } from '@/lib/tracking.mjs';
import type { YtpepsAddress, YtpepsOrder } from '@/features/store/client';

/**
 * Everything that reads or writes the order mirror outside the sync.
 *
 * The desk is local-first: the moment the store accepts an order it is written
 * here, so the dashboard, the orders table and the alerts show it before the
 * next sync would have discovered it.
 */

const now = () => new Date().toISOString();

/** Store address → the local address book. Matched on the store id. */
export function saveAddressFromStore(a: YtpepsAddress): void {
  const existing = db.select().from(addresses).where(eq(addresses.storeId, a.id)).get();
  const values = {
    storeId: a.id,
    name: a.name,
    street: a.street,
    apt: a.apt || null,
    city: a.city,
    region: a.region || null,
    postalCode: a.postalCode || null,
    phone: a.phone || null,
    isDefault: a.isDefault,
    syncedAt: now(),
  };

  if (existing) {
    db.update(addresses).set(values).where(eq(addresses.id, existing.id)).run();
    return;
  }

  db.insert(addresses)
    .values({
      ...values,
      // Never steal the local default flag from an address the operator chose.
      isDefault: false,
      createdAt: now(),
    })
    .run();
}

export function saveAddressesFromStore(list: YtpepsAddress[]): void {
  db.transaction(() => {
    for (const a of list) saveAddressFromStore(a);
  });
}

type PlacedLine = { sku: string; qty: number; productId: number; name: string; unitPrice: number; lineTotal: number };

/**
 * Write an order the desk just placed, with the profile that placed it. The
 * sync later updates status/tracking; it never touches these author columns.
 */
export function savePlacedOrder(input: {
  order: YtpepsOrder;
  profileId: number | null;
  profileLabel: string | null;
  lines: PlacedLine[];
}): void {
  const { order, profileId, profileLabel, lines } = input;
  const t = extractTracking(order);
  const ts = now();

  db.insert(orders)
    .values({
      id: order.id,
      orderNo: order.orderNo,
      status: order.status,
      paymentStatus: order.paymentStatus,
      subtotal: order.subtotal,
      shippingFee: order.shippingFee,
      total: order.total,
      paidAmount: order.paidAmount ?? 0,
      recipientName: order.recipientName ?? null,
      buyerNote: order.buyerNote ?? null,
      addressId: order.address?.id ?? null,
      createdAtApi: order.createdAt,
      updatedAtApi: order.updatedAt,
      cancelledAt: order.cancelledAt ?? null,
      packedAt: t.packedAt,
      shippedAt: t.shippedAt,
      trackingNo: t.trackingNo,
      carrier: t.carrier,
      allowedActions: JSON.stringify(order.allowedActions ?? []),
      profileId,
      profileLabel,
      syncedAt: ts,
    })
    .onConflictDoUpdate({
      target: orders.id,
      set: {
        status: order.status,
        paymentStatus: order.paymentStatus,
        subtotal: order.subtotal,
        shippingFee: order.shippingFee,
        total: order.total,
        paidAmount: order.paidAmount ?? 0,
        recipientName: order.recipientName ?? null,
        updatedAtApi: order.updatedAt,
        allowedActions: JSON.stringify(order.allowedActions ?? []),
        profileId,
        profileLabel,
        syncedAt: ts,
      },
    })
    .run();

  db.delete(orderItems).where(eq(orderItems.orderId, order.id)).run();
  db.insert(orderItems)
    .values(
      lines.map((l) => ({
        orderId: order.id,
        orderItemId: null,
        productId: l.productId,
        sku: l.sku,
        name: l.name,
        quantity: l.qty,
        unitPrice: l.unitPrice,
        lineTotal: l.lineTotal,
      })),
    )
    .run();
}

/** The orders table, newest first, with their lines grouped. */
export function listOrders(limit = 500) {
  const rows = db.select().from(orders).orderBy(desc(orders.id)).limit(limit).all();
  if (rows.length === 0) return { rows, itemsByOrder: new Map<number, (typeof orderItems.$inferSelect)[]>() };

  const ids = rows.map((r) => r.id);
  const items = db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).all();
  const itemsByOrder = new Map<number, (typeof orderItems.$inferSelect)[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.orderId);
    if (list) list.push(item);
    else itemsByOrder.set(item.orderId, [item]);
  }
  return { rows, itemsByOrder };
}

export type OrderDetail = {
  order: typeof orders.$inferSelect;
  items: (typeof orderItems.$inferSelect)[];
  parcels: (typeof parcels.$inferSelect)[];
  events: (typeof parcelEvents.$inferSelect)[];
  address: typeof addresses.$inferSelect | null;
};

/** One order with everything the detail dialog shows. */
export function orderDetail(id: number): OrderDetail | null {
  const order = db.select().from(orders).where(eq(orders.id, id)).get();
  if (!order) return null;

  const items = db.select().from(orderItems).where(eq(orderItems.orderId, id)).all();
  const parcelRows = db.select().from(parcels).where(eq(parcels.orderId, id)).all();
  const events = db.select().from(parcelEvents).where(eq(parcelEvents.orderId, id)).all();
  const address = order.addressId
    ? (db.select().from(addresses).where(eq(addresses.storeId, order.addressId)).get() ?? null)
    : null;

  return { order, items, parcels: parcelRows, events, address };
}
