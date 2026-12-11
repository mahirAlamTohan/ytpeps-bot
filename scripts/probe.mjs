/**
 * Adversarial probe — every bad way to use the desk that a script can express.
 *
 *   PROBE_BASE=http://localhost:3000 APP_PASSWORD=… node scripts/probe.mjs
 *
 * Run it against a production build (`npm run build && APP_PASSWORD=… npm start`).
 * It mints its own session cookie from the same secret the app uses, so it can
 * also test the authenticated surface without driving a browser.
 *
 * Exit code is 1 if any case fails.
 */
import { createHmac } from 'node:crypto';

const BASE = process.env.PROBE_BASE ?? 'http://localhost:3000';
const PASSWORD = process.env.APP_PASSWORD ?? '';
const SECRET = process.env.AUTH_SECRET || PASSWORD;
const SYNC = process.env.SYNC_SECRET ?? '';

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

const eq = (actual, expected, what) => {
  if (actual !== expected) throw new Error(`${what}: expected ${expected}, got ${actual}`);
};
const ok = (cond, what) => {
  if (!cond) throw new Error(what);
};

const get = (path, init) => fetch(`${BASE}${path}`, { redirect: 'manual', ...init });

/** Mint `pj_session` the way src/lib/auth.ts does. */
const mint = (ts) => {
  const mac = createHmac('sha256', SECRET).update(String(ts)).digest('base64url');
  return `pj_session=${ts}.${mac}`;
};
const SESSION = PASSWORD ? mint(Date.now()) : '';

console.log(`probing ${BASE}${PASSWORD ? ' (gated)' : ' (open / dev)'}\n`);

/* ---------------------------------------------------------------- gate ---- */
if (PASSWORD) {
  await t('anonymous / redirects to the gate', async () => {
    const res = await get('/');
    eq(res.status, 307, 'status');
    ok((res.headers.get('location') ?? '').includes('/login'), 'location should be /login');
  });

  await t('anonymous /orders leaks nothing', async () => {
    const res = await get('/orders');
    eq(res.status, 307, 'status');
    ok(!(await res.text()).includes('YT1'), 'body must not contain order numbers');
  });

  await t('anonymous /api/logs is not JSON', async () => {
    const res = await get('/api/logs');
    eq(res.status, 307, 'status');
    const body = await res.text();
    ok(!body.includes('"rows"'), 'body must not contain activity rows');
  });

  await t('forged mac is rejected', async () => {
    const res = await get('/orders', { headers: { cookie: `pj_session=${Date.now()}.deadbeef` } });
    eq(res.status, 307, 'status');
  });

  await t('expired session is rejected', async () => {
    const res = await get('/orders', { headers: { cookie: mint(Date.now() - 31 * 86_400_000) } });
    eq(res.status, 307, 'status');
  });

  await t('cookie signed with the wrong key is rejected', async () => {
    const mac = createHmac('sha256', 'not-the-secret').update(String(Date.now())).digest('base64url');
    const res = await get('/orders', { headers: { cookie: `pj_session=${Date.now()}.${mac}` } });
    eq(res.status, 307, 'status');
  });

  await t('valid session opens a page', async () => {
    const res = await get('/orders', { headers: { cookie: SESSION } });
    eq(res.status, 200, 'status');
    ok((await res.text()).includes('Orders'), 'page should render');
  });

  await t('valid session opens /api/logs', async () => {
    const res = await get('/api/logs', { headers: { cookie: SESSION } });
    eq(res.status, 200, 'status');
    const body = await res.json();
    ok(Array.isArray(body.rows), 'rows should be an array');
  });

  await t('login page is reachable and carries no session', async () => {
    const res = await get('/login');
    eq(res.status, 200, 'status');
    eq(res.headers.get('set-cookie'), null, 'set-cookie on a GET');
  });
}

/* -------------------------------------------------------------- /api/cron -- */
await t('cron: no secret → 401', async () => {
  eq((await get('/api/cron')).status, 401, 'GET status');
  eq((await get('/api/cron', { method: 'POST' })).status, 401, 'POST status');
});

await t('cron: empty secret → 401', async () => {
  const res = await get('/api/cron', { headers: { 'x-sync-secret': '' } });
  eq(res.status, 401, 'status');
});

await t('cron: wrong secret → 401', async () => {
  const res = await get('/api/cron?force=all', { method: 'POST', headers: { 'x-sync-secret': 'nope' } });
  eq(res.status, 401, 'status');
});

if (SYNC) {
  await t('cron: right secret → 200', async () => {
    const res = await get('/api/cron', { headers: { 'x-sync-secret': SYNC } });
    eq(res.status, 200, 'status');
    ok(Array.isArray((await res.json()).jobs), 'jobs should be an array');
  });

  await t('cron: header name is case-insensitive', async () => {
    const res = await get('/api/cron', { headers: { 'X-Sync-Secret': SYNC } });
    eq(res.status, 200, 'status');
  });

  await t('cron: bogus force value is ignored, not fatal', async () => {
    const res = await get('/api/cron?force=../../etc/passwd', { method: 'POST', headers: { 'x-sync-secret': SYNC } });
    ok(res.status < 500, `status ${res.status}`);
  });

  await t('cron: malformed json body does not crash', async () => {
    const res = await get('/api/cron', {
      method: 'POST',
      headers: { 'x-sync-secret': SYNC, 'content-type': 'application/json' },
      body: '{"force":',
    });
    ok(res.status < 500, `status ${res.status}`);
  });
}

/* ---------------------------------------------------------------- health -- */
await t('health: public, no secrets in the body', async () => {
  const res = await get('/api/health');
  eq(res.status, 200, 'status');
  const body = await res.text();
  for (const leak of ['password', 'token', 'secret', 'apiKey', 'ytpeps.com']) {
    ok(!body.toLowerCase().includes(leak.toLowerCase()), `body must not contain "${leak}"`);
  }
});

/* ------------------------------------------------------------------ http -- */
await t('path traversal is never served', async () => {
  for (const path of ['/../package.json', '/%2e%2e%2fpackage.json', '/..%2f..%2fetc%2fpasswd']) {
    const res = await get(path, { headers: SESSION ? { cookie: SESSION } : {} });
    const body = await res.text();
    ok(res.status !== 200, `${path} → ${res.status} (must not be served)`);
    ok(!body.includes('"dependencies"'), `${path} leaked package.json`);
    ok(!body.includes('root:'), `${path} leaked /etc/passwd`);
  }
});

await t('unknown route is a 404, not a crash', async () => {
  const res = await get('/definitely-not-a-page', { headers: SESSION ? { cookie: SESSION } : {} });
  eq(res.status, 404, 'status');
});

await t('oversized url does not 500', async () => {
  const res = await get(`/orders?q=${'a'.repeat(6000)}`, { headers: SESSION ? { cookie: SESSION } : {} });
  ok(res.status < 500, `status ${res.status}`);
});

await t('wrong method on /api/logs is 405', async () => {
  const res = await get('/api/logs', { method: 'PUT', headers: SESSION ? { cookie: SESSION } : {} });
  eq(res.status, 405, 'status');
});

await t('log cursor is garbage-tolerant', async () => {
  for (const since of ['abc', '-5', '1e309', '', '99999999999999999999']) {
    const res = await get(`/api/logs?since=${encodeURIComponent(since)}`, {
      headers: SESSION ? { cookie: SESSION } : {},
    });
    ok(res.status < 500, `since=${since} → ${res.status}`);
  }
});

await t('a Server Action POST without a session gets JSON, not a redirect', async () => {
  // A 307 to an HTML page is not followable by React's action protocol; it
  // surfaces as "this page failed to render".
  const res = await get('/orders/new', {
    method: 'POST',
    headers: { 'next-action': 'abc123', 'content-type': 'text/plain;charset=UTF-8' },
    body: '[]',
  });
  eq(res.status, 401, 'status');
  ok(/application\/json/.test(res.headers.get('content-type') ?? ''), 'content-type should be json');
});

await t('security headers are present', async () => {
  const res = await get('/login');
  eq(res.headers.get('x-frame-options'), 'DENY', 'x-frame-options');
  eq(res.headers.get('x-content-type-options'), 'nosniff', 'x-content-type-options');
  ok(res.headers.get('referrer-policy'), 'referrer-policy missing');
});

await t('no stack traces or file paths in error bodies', async () => {
  const res = await get('/api/cron?force=all', { method: 'POST' });
  const body = await res.text();
  ok(!/node_modules|at Object\.|\.ts:\d+/.test(body), 'error body looks like a stack trace');
});

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('\nfailures:\n' + failures.map((f) => `  · ${f}`).join('\n'));
  process.exit(1);
}
