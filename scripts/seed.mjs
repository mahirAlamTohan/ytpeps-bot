/**
 * Seed the SQLite mirror with real captured data so the dashboard has something
 * to show before YTPEPS credentials exist.
 *
 *   node scripts/seed.mjs
 *
 * Sources:
 *   data/products.json                 144 products from GET /products
 *   docs/captures/ytpeps_order_shapes.json   a shipped order + a packed order
 */
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dbFile = process.env.DATABASE_URL ?? './data/app.db';
fs.mkdirSync(path.dirname(path.resolve(dbFile)), { recursive: true });
const db = new Database(dbFile);
db.pragma('journal_mode = WAL');

const now = new Date().toISOString();
const products = JSON.parse(fs.readFileSync('data/products.json', 'utf8'));

const shapesPath = 'docs/captures/ytpeps_order_shapes.json';
const shapes = fs.existsSync(shapesPath)
  ? JSON.parse(fs.readFileSync(shapesPath, 'utf8'))
  : { shipped: null, packed: null };
const sampleOrders = [shapes.shipped, shapes.packed].filter(Boolean);

const insProduct = db.prepare(`
  INSERT INTO products (id, sku, name, category, category_id, price, stock, tiers, synced_at)
  VALUES (@id, @sku, @name, @category, NULL, @price, @stock, @tiers, @synced_at)
  ON CONFLICT(id) DO UPDATE SET sku=@sku, name=@name, category=@category, price=@price, stock=@stock, tiers=@tiers, synced_at=@synced_at
`);

const insOrder = db.prepare(`
  INSERT INTO orders (id, order_no, status, payment_status, subtotal, shipping_fee, total, paid_amount,
                      recipient_name, buyer_note, address_id, created_at_api, updated_at_api, cancelled_at,
                      packed_at, shipped_at, tracking_no, carrier, allowed_actions, synced_at)
  VALUES (@id, @order_no, @status, @payment_status, @subtotal, @shipping_fee, @total, @paid_amount,
          @recipient_name, @buyer_note, @address_id, @created_at_api, @updated_at_api, NULL,
          @packed_at, @shipped_at, @tracking_no, @carrier, @allowed_actions, @synced_at)
  ON CONFLICT(id) DO UPDATE SET status=@status, payment_status=@payment_status, total=@total,
    packed_at=@packed_at, shipped_at=@shipped_at, tracking_no=@tracking_no, carrier=@carrier, synced_at=@synced_at
`);

const insItem = db.prepare(`
  INSERT INTO order_items (order_id, order_item_id, product_id, sku, name, quantity, unit_price, line_total)
  VALUES (@order_id, @order_item_id, @product_id, @sku, @name, @quantity, @unit_price, @line_total)
`);
const insParcel = db.prepare(`
  INSERT INTO parcels (id, order_id, parcel_no, status, tracking_no, carrier, packed_at, shipped_at, received_at)
  VALUES (@id, @order_id, @parcel_no, @status, @tracking_no, @carrier, @packed_at, @shipped_at, @received_at)
  ON CONFLICT(id) DO UPDATE SET status=@status, tracking_no=@tracking_no, shipped_at=@shipped_at
`);
const insEvent = db.prepare(`
  INSERT INTO parcel_events (parcel_id, order_id, type, from_status, to_status, note, occurred_at)
  VALUES (@parcel_id, @order_id, @type, @from_status, @to_status, @note, @occurred_at)
`);

const seed = db.transaction(() => {
  for (const p of products) {
    insProduct.run({
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      price: p.price,
      stock: p.stock,
      tiers: JSON.stringify(
        (p.tiers ?? []).map(([min, max, unitPrice]) => ({ minQuantity: min, maxQuantity: max, unitPrice })),
      ),
      synced_at: now,
    });
  }

  let itemCount = 0;
  for (const o of sampleOrders) {
    const parcels = o.parcels ?? [];
    const packedAt =
      parcels
        .map((p) => p.packedAt)
        .filter(Boolean)
        .sort()[0] ?? null;
    const shippedAt =
      parcels
        .map((p) => p.shippedAt)
        .filter(Boolean)
        .sort()[0] ?? null;
    const trackingNo = parcels.map((p) => p.trackingNo).filter(Boolean)[0] ?? null;

    insOrder.run({
      id: o.id,
      order_no: o.orderNo,
      status: o.status,
      payment_status: o.paymentStatus,
      subtotal: o.subtotal,
      shipping_fee: o.shippingFee,
      total: o.total,
      paid_amount: o.paidAmount ?? 0,
      recipient_name: o.recipientName ?? null,
      buyer_note: o.buyerNote ?? null,
      address_id: o.address?.id ?? null,
      created_at_api: o.createdAt,
      updated_at_api: o.updatedAt,
      packed_at: packedAt,
      shipped_at: shippedAt,
      tracking_no: trackingNo ?? null,
      carrier: parcels.map((p) => p.carrier).filter(Boolean)[0] ?? null,
      allowed_actions: JSON.stringify(o.allowedActions ?? []),
      synced_at: now,
    });

    db.prepare('DELETE FROM order_items WHERE order_id = ?').run(o.id);
    for (const i of o.items ?? []) {
      insItem.run({
        order_id: o.id,
        order_item_id: i.orderItemId ?? null,
        product_id: i.productId ?? null,
        sku: i.sku ?? null,
        name: i.name,
        quantity: i.quantity,
        unit_price: i.unitPrice,
        line_total: i.lineTotal,
      });
      itemCount++;
    }

    for (const p of parcels) {
      insParcel.run({
        id: p.id,
        order_id: o.id,
        parcel_no: p.parcelNo ?? null,
        status: p.status,
        tracking_no: p.trackingNo ?? null,
        carrier: p.carrier ?? null,
        packed_at: p.packedAt ?? null,
        shipped_at: p.shippedAt ?? null,
        received_at: p.receivedAt ?? null,
      });
      db.prepare('DELETE FROM parcel_events WHERE parcel_id = ?').run(p.id);
      for (const e of p.events ?? []) {
        insEvent.run({
          parcel_id: p.id,
          order_id: o.id,
          type: e.type,
          from_status: e.fromStatus ?? null,
          to_status: e.toStatus ?? null,
          note: e.note ?? null,
          occurred_at: e.occurredAt ?? null,
        });
      }
    }
  }

  db.prepare(`INSERT INTO sync_runs (started_at, finished_at, ok, source, detail) VALUES (?, ?, 1, 'seed', ?)`).run(
    now,
    now,
    JSON.stringify({ products: products.length, orders: sampleOrders.length, items: itemCount }),
  );
});

seed();
const p = db.prepare('SELECT count(*) n FROM products').get().n;
const o = db.prepare('SELECT count(*) n FROM orders').get().n;
const t = db.prepare('SELECT count(*) n FROM parcels WHERE tracking_no IS NOT NULL').get().n;
console.log(`seeded: ${p} products, ${o} orders, ${t} parcel(s) with tracking`);
db.close();
