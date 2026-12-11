import { sqliteTable, integer, text, real, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Mirror of the YTPEPS customer catalogue + everything we learn about orders.
 * Ids are the upstream API ids so re-syncing is an upsert, never a duplicate.
 */

export const products = sqliteTable(
  'products',
  {
    id: integer('id').primaryKey(),
    sku: text('sku').notNull(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    categoryId: integer('category_id'),
    price: real('price').notNull(),
    stock: integer('stock').notNull().default(0),
    /** 0 once the store stops listing it — keeps history, hides it from the picker. */
    available: integer('available').notNull().default(1),
    tiers: text('tiers'), // JSON [{min,max,unitPrice}]
    syncedAt: text('synced_at').notNull(),
  },
  (t) => ({
    skuIdx: uniqueIndex('products_sku_idx').on(t.sku),
    nameIdx: index('products_name_idx').on(t.name),
    catIdx: index('products_category_idx').on(t.category),
  }),
);

/**
 * The operator's own address book (not a mirror of the store's). `storeId` is
 * filled in once the address has been pushed to ytpeps, so a repeat order can
 * reuse it instead of creating a duplicate.
 */
export const addresses = sqliteTable('addresses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  storeId: integer('store_id'),
  label: text('label'),
  name: text('name').notNull(),
  street: text('street').notNull(),
  apt: text('apt'),
  city: text('city').notNull(),
  region: text('region'),
  postalCode: text('postal_code'),
  phone: text('phone'),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  syncedAt: text('synced_at'),
});

export const orders = sqliteTable(
  'orders',
  {
    id: integer('id').primaryKey(),
    orderNo: text('order_no').notNull(),
    status: text('status').notNull(),
    paymentStatus: text('payment_status').notNull(),
    subtotal: real('subtotal').notNull().default(0),
    shippingFee: real('shipping_fee').notNull().default(0),
    total: real('total').notNull().default(0),
    paidAmount: real('paid_amount').notNull().default(0),
    recipientName: text('recipient_name'),
    buyerNote: text('buyer_note'),
    addressId: integer('address_id'),
    createdAtApi: text('created_at_api'),
    updatedAtApi: text('updated_at_api'),
    cancelledAt: text('cancelled_at'),
    packedAt: text('packed_at'), // first parcel_packed event
    shippedAt: text('shipped_at'), // first parcel_shipped event
    trackingNo: text('tracking_no'), // denormalised, first parcel that has one
    carrier: text('carrier'),
    allowedActions: text('allowed_actions'), // JSON
    profileId: integer('profile_id'), // which store login placed it
    profileLabel: text('profile_label'),
    syncedAt: text('synced_at').notNull(),
  },
  (t) => ({
    noIdx: uniqueIndex('orders_no_idx').on(t.orderNo),
    statusIdx: index('orders_status_idx').on(t.status),
    trackIdx: index('orders_tracking_idx').on(t.trackingNo),
  }),
);

export const orderItems = sqliteTable(
  'order_items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id').notNull(),
    orderItemId: integer('order_item_id'),
    productId: integer('product_id'),
    sku: text('sku'),
    name: text('name').notNull(),
    quantity: integer('quantity').notNull(),
    unitPrice: real('unit_price').notNull(),
    lineTotal: real('line_total').notNull(),
  },
  (t) => ({ orderIdx: index('order_items_order_idx').on(t.orderId) }),
);

export const parcels = sqliteTable(
  'parcels',
  {
    id: integer('id').primaryKey(),
    orderId: integer('order_id').notNull(),
    parcelNo: integer('parcel_no'),
    status: text('status').notNull(),
    trackingNo: text('tracking_no'),
    carrier: text('carrier'),
    packedAt: text('packed_at'),
    shippedAt: text('shipped_at'),
    receivedAt: text('received_at'),
  },
  (t) => ({ orderIdx: index('parcels_order_idx').on(t.orderId) }),
);

export const parcelEvents = sqliteTable(
  'parcel_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    parcelId: integer('parcel_id').notNull(),
    orderId: integer('order_id').notNull(),
    type: text('type').notNull(),
    fromStatus: text('from_status'),
    toStatus: text('to_status'),
    note: text('note'),
    occurredAt: text('occurred_at'),
  },
  (t) => ({ parcelIdx: index('parcel_events_parcel_idx').on(t.parcelId) }),
);

/** Store logins. The password is AES-256-GCM sealed; see src/lib/crypto.ts. */
export const profiles = sqliteTable('profiles', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  label: text('label').notNull(),
  email: text('email').notNull(),
  passwordEnc: text('password_enc').notNull(),
  merchant: text('merchant'),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  lastUsedAt: text('last_used_at'),
  /** soft delete: the row stays so orders keep their author; the UI hides it. */
  deletedAt: text('deleted_at'),
});

/**
 * Everything the operator does, in one append-only stream, read by /logs.
 */
export const activity = sqliteTable(
  'activity',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    at: text('at').notNull(),
    kind: text('kind').notNull(), // order | order_failed | config | profile | address | sync | auth
    level: text('level').notNull().default('info'), // info | success | warning | danger
    title: text('title').notNull(),
    detail: text('detail'),
    meta: text('meta'), // JSON blob: orderNo, totals, ids…
  },
  (t) => ({ atIdx: index('activity_at_idx').on(t.at), kindIdx: index('activity_kind_idx').on(t.kind) }),
);

/**
 * Things the operator needs to know about: a tracking number landed, an order
 * was cancelled by the store, a sync failed. The dashboard reads these; the
 * header bell shows the unread count.
 */
export const notifications = sqliteTable(
  'notifications',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    at: text('at').notNull(),
    kind: text('kind').notNull(), // tracking | rejected | order | status | sync | system
    level: text('level').notNull().default('info'), // info | success | warning | danger
    title: text('title').notNull(),
    detail: text('detail'),
    href: text('href'),
    orderNo: text('order_no'),
    readAt: text('read_at'),
  },
  (t) => ({ atIdx: index('notifications_at_idx').on(t.at), readIdx: index('notifications_read_idx').on(t.readAt) }),
);

/** Small key/value store: cached bearer token, bookkeeping */
export const kv = sqliteTable('kv', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/**
 * Operator-editable configuration. Everything that is not a boot-time runtime
 * switch (ALLOW_ORDERS, DATABASE_URL, SYNC_SECRET, CREDENTIALS_KEY, APP_PASSWORD)
 * lives here and is edited from /settings. Passwords live in
 * `profiles` and are AES-sealed there.
 */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const syncRuns = sqliteTable('sync_runs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  startedAt: text('started_at').notNull(),
  finishedAt: text('finished_at'),
  ok: integer('ok', { mode: 'boolean' }).notNull().default(false),
  source: text('source').notNull().default('cron'), // cron | seed | manual
  detail: text('detail'),
});

export type Product = typeof products.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Parcel = typeof parcels.$inferSelect;
