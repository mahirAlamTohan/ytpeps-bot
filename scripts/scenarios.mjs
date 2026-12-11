/**
 * Scenario harness — the states a real desk actually lands in, not just hostile
 * HTTP. Runs against a *copy* of the database so nothing here touches live data.
 *
 *   cp data/app.db data/scenario.db
 *   DATABASE_URL=./data/scenario.db APP_PASSWORD=… npm start
 *   SCENARIO_BASE=http://localhost:3300 APP_PASSWORD=… SYNC_SECRET=… \
 *     node scripts/scenarios.mjs
 *
 * Every scenario restores what it changed (profile, catalogue, base URL).
 */
import Database from 'better-sqlite3';
import { createHmac } from 'node:crypto';

const BASE = process.env.SCENARIO_BASE ?? 'http://localhost:3300';
const PASSWORD = process.env.APP_PASSWORD ?? '';
const SYNC = process.env.SYNC_SECRET ?? '';
const SECRET = process.env.AUTH_SECRET || PASSWORD;

const db = new Database(process.env.DATABASE_URL ?? './data/scenario.db');

let pass = 0;
const failures = [];
const t = async (name, fn) => {
  try {
    await fn();
    pass++;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failures.push(`${name} — ${err.message}`);
    console.error(`  FAIL ${name}\n         ${err.message}`);
  }
};
const eq = (a, b, what) => {
  if (a !== b) throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};
const ok = (c, what) => {
  if (!c) throw new Error(what);
};

const mint = () => {
  const ts = Date.now();
  return `pj_session=${ts}.${createHmac('sha256', SECRET).update(String(ts)).digest('base64url')}`;
};
const cookie = PASSWORD ? { cookie: mint() } : {};
const get = (p, init) => fetch(`${BASE}${p}`, { redirect: 'manual', ...init });

const setBase = (url) => db.prepare("insert into settings (key,value,updated_at) values ('ytpeps.baseUrl',?,?) on conflict(key) do update set value=excluded.value").run(url, new Date().toISOString());
const baseUrl = () => db.prepare("select value from settings where key='ytpeps.baseUrl'").get()?.value ?? 'https://ytpeps.com';

console.log(`scenarios against ${BASE} (db: ${process.env.DATABASE_URL ?? './data/scenario.db'})\n`);

/* S1 — a profile is deleted after it has placed orders */
await t('S1 deleting a profile keeps its orders readable', async () => {
  const profile = db.prepare('select id,label from profiles order by id limit 1').get();
  const order = db.prepare('select order_no, profile_id, profile_label from orders order by id limit 1').get();
  ok(profile, 'need a profile to simulate an order placed with it');
  ok(order, 'need an order to test');

  // Simulate: this order was placed with that profile, then the profile was deleted.
  db.prepare('update orders set profile_id=?, profile_label=? where order_no=?').run(profile.id, profile.label, order.order_no);
  const savedProfile = db.prepare('select * from profiles where id=?').get(profile.id);
  db.prepare('delete from profiles where id=?').run(profile.id);
  try {
    const res = await get('/orders', { headers: cookie });
    eq(res.status, 200, 'status');
    const html = await res.text();
    ok(html.includes(order.order_no), 'the order must still be listed');
    ok(html.includes(profile.label), 'the label recorded at placement must survive the deletion');
  } finally {
    db.prepare(
      'insert into profiles (id,label,email,password_enc,merchant,is_default,created_at,updated_at,last_used_at) values (?,?,?,?,?,?,?,?,?)',
    ).run(
      savedProfile.id,
      savedProfile.label,
      savedProfile.email,
      savedProfile.password_enc,
      savedProfile.merchant,
      savedProfile.is_default,
      savedProfile.created_at,
      savedProfile.updated_at,
      savedProfile.last_used_at,
    );
    db.prepare('update orders set profile_id=?, profile_label=? where order_no=?').run(
      order.profile_id,
      order.profile_label,
      order.order_no,
    );
  }
});

/* S2 — no store login configured */
await t('S2 with no profiles the order page still renders and explains itself', async () => {
  const saved = db.prepare('select * from profiles').all();
  db.prepare('delete from profiles').run();
  try {
    const res = await get('/orders/new', { headers: cookie });
    eq(res.status, 200, 'status');
    const html = await res.text();
    ok(/profile|store login/i.test(html), 'page should mention the missing store login');
  } finally {
    const ins = db.prepare('insert into profiles (id,label,email,password_enc,is_default,created_at,updated_at) values (?,?,?,?,?,?,?)');
    for (const p of saved) {
      ins.run(p.id, p.label, p.email, p.password_enc, p.is_default, p.created_at, p.updated_at);
    }
  }
});

/* S3 — catalogue not synced yet */
await t('S3 an empty catalogue does not break the order page', async () => {
  const saved = db.prepare('select * from products').all();
  db.prepare('delete from products').run();
  try {
    const res = await get('/orders/new', { headers: cookie });
    eq(res.status, 200, 'status');
    const html = await res.text();
    ok(/catalogue|products|sync/i.test(html), 'page should point at the sync');
  } finally {
    const ins = db.prepare(
      'insert into products (id,sku,name,category,category_id,price,stock,tiers,synced_at) values (?,?,?,?,?,?,?,?,?)',
    );
    for (const p of saved) {
      ins.run(p.id, p.sku, p.name, p.category, p.category_id, p.price, p.stock, p.tiers, p.synced_at);
    }
  }
});

/* S4 — the store is down */
if (SYNC) {
  await t('S4 store unreachable → red alert, no crash, health says so', async () => {
    const before = baseUrl();
    setBase('http://127.0.0.1:9');
    try {
      const res = await get('/api/cron?force=sync', { method: 'POST', headers: { 'x-sync-secret': SYNC } });
      ok(res.status < 600, `status ${res.status}`);
      const body = await res.json();
      ok(body.results.some((r) => r.id === 'sync' && r.ok === false), 'sync should report failure');

      const note = db.prepare("select kind,level from notifications where kind='sync' order by id desc limit 1").get();
      eq(note?.level, 'danger', 'failure alert level');

      const health = await (await get('/api/health')).json();
      eq(health.lastSync.ok, false, 'health should expose the failed sync');
    } finally {
      setBase(before);
    }
  });

  /* S5 — two ticks at once */
  await t('S5 overlapping forced syncs: one runs, the other is skipped', async () => {
    const [a, b] = await Promise.all([
      get('/api/cron?force=sync', { method: 'POST', headers: { 'x-sync-secret': SYNC } }).then((r) => r.json()),
      get('/api/cron?force=sync', { method: 'POST', headers: { 'x-sync-secret': SYNC } }).then((r) => r.json()),
    ]);
    const messages = [...a.results, ...b.results].map((r) => r.message ?? '');
    ok(
      messages.some((m) => /already running/.test(m)) || messages.filter((m) => /products/.test(m)).length === 1,
      `expected one run and one skip, got: ${messages.join(' | ')}`,
    );
  });
}

/* S7 — a poisoned row must not take the page down */
await t('S7 an unknown notification kind renders neutrally', async () => {
  const id = db
    .prepare("insert into notifications (at,kind,level,title,detail,href,order_no) values (?,?,?,?,?,?,?)")
    .run(new Date().toISOString(), 'from_the_future', 'chartreuse', 'Poison row', null, null, null).lastInsertRowid;
  try {
    const list = await get('/notifications', { headers: cookie });
    eq(list.status, 200, 'status');
    ok((await list.text()).includes('Poison row'), 'row should render');
    const home = await get('/', { headers: cookie });
    eq(home.status, 200, 'dashboard status');
  } finally {
    db.prepare('delete from notifications where id=?').run(id);
  }
});

/* S8 — the session disappears while a form is open */
await t('S8a posting an action without a session redirects, never 500s', async () => {
  const res = await fetch(`${BASE}/settings`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE },
    body: 'order.freightFee=1',
  });
  ok(res.status === 307 || res.status === 303, `expected a redirect, got ${res.status}`);
});

/* S10 — write while a sync runs (WAL must hold) */
if (SYNC) {
  await t('S10 a settings write during a sync does not fail', async () => {
    const sync = get('/api/cron?force=sync', { method: 'POST', headers: { 'x-sync-secret': SYNC } });
    await new Promise((r) => setTimeout(r, 150));
    const started = Date.now();
    db.prepare("insert into settings (key,value,updated_at) values ('order.freightFee','85',?) on conflict(key) do update set value=excluded.value").run(
      new Date().toISOString(),
    );
    ok(Date.now() - started < 6000, 'write blocked behind the sync for too long');
    await sync;
  });
}

db.close();
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('\nfailures:\n' + failures.map((f) => `  · ${f}`).join('\n'));
  process.exit(1);
}
