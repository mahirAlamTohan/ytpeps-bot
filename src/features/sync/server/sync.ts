import { db } from '@/lib/db';
import { orders, orderItems, parcels, parcelEvents, products, syncRuns } from '@/lib/db/schema';
import { eq, notInArray } from 'drizzle-orm';
import { getClient, type YtpepsOrder } from '@/features/store/client';
import { extractTracking } from '@/lib/tracking.mjs';
import { logActivity } from '@/features/activity/server/activity';
import { notify } from '@/features/notifications/server/notifications';
import { saveAddressesFromStore } from '@/features/orders/server/repository';

const now = () => new Date().toISOString();

/** `1 order` / `2 orders`; the irregular plural is passed when it is not +s. */
const pl = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function syncProducts(): Promise<number> {
  const api = getClient();
  const list = await api.products();
  const ts = now();
  db.transaction((tx) => {
    for (const p of list) {
      tx.insert(products)
        .values({
          id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          categoryId: p.categoryId,
          price: p.price,
          stock: p.stock,
          available: 1,
          tiers: JSON.stringify(p.quantityPrices ?? []),
          syncedAt: ts,
        })
        .onConflictDoUpdate({
          target: products.id,
          set: {
            sku: p.sku,
            name: p.name,
            category: p.category,
            categoryId: p.categoryId,
            price: p.price,
            stock: p.stock,
            available: 1,
            tiers: JSON.stringify(p.quantityPrices ?? []),
            syncedAt: ts,
          },
        })
        .run();
    }
    // Anything the store no longer lists disappears from the picker but stays in
    // the table, so old orders still resolve their names.
    const keep = list.map((p) => p.id);
    const gone = keep.length
      ? tx.select({ id: products.id }).from(products).where(notInArray(products.id, keep)).all()
      : [];
    for (const row of gone) {
      tx.update(products).set({ available: 0, stock: 0 }).where(eq(products.id, row.id)).run();
    }
  });
  return list.length;
}

/** Orders that can still gain a tracking number, or that we have never seen. */
async function needsDetail(
  order: YtpepsOrder,
  known: Map<number, { status: string; trackingNo: string | null }>,
): Promise<boolean> {
  const seen = known.get(order.id);
  if (!seen) return true;
  if (order.status === seen.status) return false; // nothing moved since last sync
  return ['packed', 'shipped', 'received'].includes(order.status);
}

async function syncOrders(): Promise<{ seen: number; detailed: number; tracking: number; alerts: number }> {
  const api = getClient();
  const first = await api.orders(1);
  const perPage = first.items.length || 10;
  const pages = Math.max(1, Math.ceil(first.total / perPage));

  const known = new Map<number, { status: string; trackingNo: string | null }>(
    db
      .select({ id: orders.id, status: orders.status, trackingNo: orders.trackingNo })
      .from(orders)
      .all()
      .map((r) => [r.id, { status: r.status, trackingNo: r.trackingNo }]),
  );

  const all: YtpepsOrder[] = [...first.items];
  for (let p = 2; p <= pages; p++) all.push(...(await api.orders(p)).items);

  let detailed = 0;
  let withTracking = 0;
  let alerts = 0;
  const fresh: { orderNo: string; recipient: string | null; total: number; status: string }[] = [];
  const ts = now();

  for (const summary of all) {
    const prev = known.get(summary.id);
    let order = summary;
    const detailedThisRun = await needsDetail(summary, known);
    if (detailedThisRun) {
      order = await api.order(summary.id);
      detailed++;
    }
    const t = extractTracking(order);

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
        syncedAt: ts,
      })
      .onConflictDoUpdate({
        target: orders.id,
        set: {
          status: order.status,
          paymentStatus: order.paymentStatus,
          total: order.total,
          paidAmount: order.paidAmount ?? 0,
          updatedAtApi: order.updatedAt,
          cancelledAt: order.cancelledAt ?? null,
          allowedActions: JSON.stringify(order.allowedActions ?? []),
          syncedAt: ts,
          // The list endpoint carries no parcels. Only overwrite the tracking
          // columns when this run actually fetched the detail, otherwise an
          // incremental sync would erase numbers it never asked for.
          ...(detailedThisRun
            ? {
                packedAt: t.packedAt,
                shippedAt: t.shippedAt,
                trackingNo: t.trackingNo,
                carrier: t.carrier,
              }
            : {}),
        },
      })
      .run();
    if (t.trackingNo) withTracking++;

    // Alerts the operator should see next time they open the app. These are the
    // only way a store-side change (a cancellation two hours later, a tracking
    // number appearing) becomes visible without staring at the orders table.
    if (!prev) {
      // Collected, not notified one by one: the first sync of an existing
      // account would otherwise fire one alert per historical order.
      fresh.push({
        orderNo: order.orderNo,
        recipient: order.recipientName ?? null,
        total: order.total,
        status: order.status,
      });
    } else {
      if (prev.status !== order.status) {
        if (order.status === 'cancelled') {
          notify({
            kind: 'rejected',
            level: 'danger',
            title: `Order ${order.orderNo} was cancelled`,
            detail: `The store cancelled it (was ${prev.status}). Nothing is owed on it — the mirror is up to date.`,
            href: '/orders',
            orderNo: order.orderNo,
          });
        } else {
          notify({
            kind: 'status',
            title: `${order.orderNo} → ${order.status}`,
            detail: `Moved from ${prev.status}${order.status === 'packed' ? ' — paid and packed' : ''}`,
            href: '/orders',
            orderNo: order.orderNo,
          });
        }
        alerts++;
      }
      if (t.trackingNo && !prev.trackingNo) {
        notify({
          kind: 'tracking',
          title: `Tracking for ${order.orderNo}`,
          detail: `${t.carrier ? `${t.carrier} · ` : ''}${t.trackingNo}`,
          href: '/orders',
          orderNo: order.orderNo,
        });
        alerts++;
      }
    }

    if (Array.isArray(order.items)) {
      db.delete(orderItems).where(eq(orderItems.orderId, order.id)).run();
      db.insert(orderItems)
        .values(
          order.items.map((i) => ({
            orderId: order.id,
            orderItemId: i.orderItemId ?? null,
            productId: i.productId ?? null,
            sku: i.sku ?? null,
            name: i.name,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            lineTotal: i.lineTotal,
          })),
        )
        .run();
    }

    for (const p of order.parcels ?? []) {
      const seenEvents = new Set(
        db
          .select()
          .from(parcelEvents)
          .where(eq(parcelEvents.parcelId, p.id))
          .all()
          .map((e) => `${e.type}|${e.occurredAt ?? ''}|${e.toStatus ?? ''}`),
      );
      db.insert(parcels)
        .values({
          id: p.id,
          orderId: order.id,
          parcelNo: p.parcelNo ?? null,
          status: p.status,
          trackingNo: p.trackingNo ?? null,
          carrier: p.carrier ?? null,
          packedAt: p.packedAt ?? null,
          shippedAt: p.shippedAt ?? null,
          receivedAt: p.receivedAt ?? null,
        })
        .onConflictDoUpdate({
          target: parcels.id,
          set: {
            status: p.status,
            trackingNo: p.trackingNo ?? null,
            carrier: p.carrier ?? null,
            packedAt: p.packedAt ?? null,
            shippedAt: p.shippedAt ?? null,
            receivedAt: p.receivedAt ?? null,
          },
        })
        .run();

      for (const e of p.events ?? []) {
        // Events are append-only, keyed by what actually happened — not by
        // "this parcel already has events", which used to drop everything
        // after the first sync.
        const key = `${e.type}|${e.occurredAt ?? ''}|${e.toStatus ?? ''}`;
        if (seenEvents.has(key)) continue;
        seenEvents.add(key);
        db.insert(parcelEvents)
          .values({
            parcelId: p.id,
            orderId: order.id,
            type: e.type,
            fromStatus: e.fromStatus ?? null,
            toStatus: e.toStatus ?? null,
            note: e.note ?? null,
            occurredAt: e.occurredAt ?? null,
          })
          .run();
      }
    }
  }

  // New orders: individual alerts when it is a trickle, one summary when a
  // first sync imports the whole history at once.
  if (fresh.length > 0 && fresh.length <= 3) {
    for (const o of fresh) {
      notify({
        kind: 'order',
        title: `New order ${o.orderNo}`,
        detail: `${o.recipient ?? 'unknown recipient'} · $${o.total.toFixed(2)} · ${o.status}`,
        href: '/orders',
        orderNo: o.orderNo,
      });
      alerts++;
    }
  } else if (fresh.length > 3) {
    notify({
      kind: 'order',
      title: `${fresh.length} orders mirrored`,
      detail: `Newest: ${fresh[0].orderNo} — ${fresh[0].recipient ?? 'unknown'} · $${fresh[0].total.toFixed(2)}`,
      href: '/orders',
    });
    alerts++;
  }

  return { seen: all.length, detailed, tracking: withTracking, alerts };
}

/** The store's address book is the authoritative one; mirror it locally. */
async function syncAddresses(): Promise<number> {
  const api = getClient();
  const list = await api.addresses();
  saveAddressesFromStore(list);
  return list.length;
}

export async function runSync(source = 'cron') {
  const startedAt = now();
  const run = db.insert(syncRuns).values({ startedAt, source, ok: false }).returning({ id: syncRuns.id }).get();
  try {
    const productCount = await syncProducts();
    const addressCount = await syncAddresses();
    const orderStats = await syncOrders();
    db.update(syncRuns)
      .set({
        ok: true,
        finishedAt: now(),
        detail: JSON.stringify({ products: productCount, addresses: addressCount, ...orderStats }),
      })
      .where(eq(syncRuns.id, run.id))
      .run();
    logActivity({
      kind: 'sync',
      level: 'success',
      title: 'Sync complete',
      detail: `${pl(productCount, 'product')} · ${pl(addressCount, 'address', 'addresses')} · ${pl(orderStats.seen, 'order')} seen, ${orderStats.detailed} detailed, ${pl(orderStats.alerts, 'alert')}`,
      meta: { source, products: productCount, addresses: addressCount, ...orderStats },
    });
    return { ok: true, products: productCount, addresses: addressCount, ...orderStats };
  } catch (err) {
    db.update(syncRuns)
      .set({ ok: false, finishedAt: now(), detail: err instanceof Error ? err.message : String(err) })
      .where(eq(syncRuns.id, run.id))
      .run();
    logActivity({
      kind: 'sync',
      level: 'danger',
      title: 'Sync failed',
      detail: err instanceof Error ? err.message : String(err),
      meta: { source },
    });
    notify({
      kind: 'sync',
      level: 'danger',
      title: 'Sync failed',
      detail: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}
