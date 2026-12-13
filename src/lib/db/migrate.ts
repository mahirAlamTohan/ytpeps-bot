import type Database from 'better-sqlite3';

/**
 * Schema bootstrap and forward migrations.
 *
 * The desk runs on a single SQLite file that may be brand new (a fresh VPS, a new
 * development checkout) or years old. Both cases take the same path: open the
 * file, apply every step that has not been applied yet, record it.
 *
 * Steps are additive and idempotent. The first one is the whole schema in
 * `CREATE TABLE IF NOT EXISTS` form, so an existing database — created by an
 * older build or by `drizzle-kit push` — simply skips it.
 */

type Step = {
  name: string;
  up: (db: Database.Database) => void;
};

function hasTable(db: Database.Database, table: string): boolean {
  return Boolean(db.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table));
}

function hasColumn(db: Database.Database, table: string, column: string): boolean {
  if (!hasTable(db, table)) return false;
  const rows = db.prepare(`pragma table_info(${table})`).all() as { name: string }[];
  return rows.some((row) => row.name === column);
}

/** `alter table … add column` that is safe to re-run and safe on a missing table. */
function addColumn(db: Database.Database, table: string, column: string, definition: string): void {
  if (!hasTable(db, table) || hasColumn(db, table, column)) return;
  db.exec(`alter table ${table} add column ${column} ${definition}`);
}

const INITIAL_SCHEMA = `
create table if not exists products (
  id integer primary key,
  sku text not null,
  name text not null,
  category text not null,
  category_id integer,
  price real not null,
  stock integer not null default 0,
  available integer not null default 1,
  tiers text,
  synced_at text not null
);
create unique index if not exists products_sku_idx on products (sku);
create index if not exists products_name_idx on products (name);
create index if not exists products_category_idx on products (category);

create table if not exists addresses (
  id integer primary key autoincrement,
  store_id integer,
  label text,
  name text not null,
  street text not null,
  apt text,
  city text not null,
  region text,
  postal_code text,
  phone text,
  is_default integer not null default 0,
  created_at text not null,
  synced_at text
);
create unique index if not exists addresses_store_idx on addresses (store_id) where store_id is not null;

create table if not exists orders (
  id integer primary key,
  order_no text not null,
  status text not null,
  payment_status text not null,
  subtotal real not null default 0,
  shipping_fee real not null default 0,
  total real not null default 0,
  paid_amount real not null default 0,
  recipient_name text,
  buyer_note text,
  address_id integer,
  created_at_api text,
  updated_at_api text,
  cancelled_at text,
  packed_at text,
  shipped_at text,
  tracking_no text,
  carrier text,
  allowed_actions text,
  profile_id integer,
  profile_label text,
  synced_at text not null
);
create unique index if not exists orders_no_idx on orders (order_no);
create index if not exists orders_status_idx on orders (status);
create index if not exists orders_tracking_idx on orders (tracking_no);

create table if not exists order_items (
  id integer primary key autoincrement,
  order_id integer not null,
  order_item_id integer,
  product_id integer,
  sku text,
  name text not null,
  quantity integer not null,
  unit_price real not null,
  line_total real not null
);
create index if not exists order_items_order_idx on order_items (order_id);

create table if not exists parcels (
  id integer primary key,
  order_id integer not null,
  parcel_no integer,
  status text not null,
  tracking_no text,
  carrier text,
  packed_at text,
  shipped_at text,
  received_at text
);
create index if not exists parcels_order_idx on parcels (order_id);

create table if not exists parcel_events (
  id integer primary key autoincrement,
  parcel_id integer not null,
  order_id integer not null,
  type text not null,
  from_status text,
  to_status text,
  note text,
  occurred_at text
);
create index if not exists parcel_events_parcel_idx on parcel_events (parcel_id);

create table if not exists profiles (
  id integer primary key autoincrement,
  label text not null,
  email text not null,
  password_enc text not null,
  merchant text,
  is_default integer not null default 0,
  created_at text not null,
  updated_at text not null,
  last_used_at text,
  deleted_at text
);

create table if not exists activity (
  id integer primary key autoincrement,
  at text not null,
  kind text not null,
  level text not null default 'info',
  title text not null,
  detail text,
  meta text
);
create index if not exists activity_at_idx on activity (at);
create index if not exists activity_kind_idx on activity (kind);

create table if not exists notifications (
  id integer primary key autoincrement,
  at text not null,
  kind text not null,
  level text not null default 'info',
  title text not null,
  detail text,
  href text,
  order_no text,
  read_at text
);
create index if not exists notifications_at_idx on notifications (at);
create index if not exists notifications_read_idx on notifications (read_at);

create table if not exists kv (
  key text primary key,
  value text not null,
  updated_at text not null
);

create table if not exists settings (
  key text primary key,
  value text not null,
  updated_at text not null
);

create table if not exists sync_runs (
  id integer primary key autoincrement,
  started_at text not null,
  finished_at text,
  ok integer not null default 0,
  source text not null default 'cron',
  detail text
);
`;

const STEPS: Step[] = [
  {
    name: '0001_initial_schema',
    up: (db) => db.exec(INITIAL_SCHEMA),
  },
  {
    /** Columns added after the first release; existing files get them here. */
    name: '0002_late_columns',
    up: (db) => {
      addColumn(db, 'products', 'available', 'integer not null default 1');
      addColumn(db, 'profiles', 'deleted_at', 'text');
      addColumn(db, 'orders', 'profile_id', 'integer');
      addColumn(db, 'orders', 'profile_label', 'text');
      addColumn(db, 'addresses', 'store_id', 'integer');
      addColumn(db, 'addresses', 'synced_at', 'text');
    },
  },
  {
    /** A store address may only be mirrored once. */
    name: '0003_address_store_unique',
    up: (db) =>
      db.exec(
        'create unique index if not exists addresses_store_idx on addresses (store_id) where store_id is not null',
      ),
  },
];

export function migrate(db: Database.Database): { applied: string[]; total: number } {
  db.exec('create table if not exists _migrations (name text primary key, applied_at text not null)');
  const done = new Set(
    (db.prepare('select name from _migrations').all() as { name: string }[]).map((row) => row.name),
  );

  const applied: string[] = [];
  for (const step of STEPS) {
    if (done.has(step.name)) continue;
    const run = db.transaction(() => {
      step.up(db);
      db.prepare('insert into _migrations (name, applied_at) values (?, ?)').run(step.name, new Date().toISOString());
    });
    run();
    applied.push(step.name);
  }

  return { applied, total: STEPS.length };
}
