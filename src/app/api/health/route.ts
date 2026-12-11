export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { orders, products, syncRuns } from '@/lib/db/schema';
import { sql } from 'drizzle-orm';

export async function GET() {
  const p =
    db
      .select({ n: sql<number>`count(*)` })
      .from(products)
      .get()?.n ?? 0;
  const o =
    db
      .select({ n: sql<number>`count(*)` })
      .from(orders)
      .get()?.n ?? 0;
  const last =
    db
      .select()
      .from(syncRuns)
      .orderBy(sql`id desc`)
      .limit(1)
      .get() ?? null;

  return NextResponse.json({
    ok: true,
    time: new Date().toISOString(),
    counts: { products: p, orders: o },
    lastSync: last ? { at: last.finishedAt ?? last.startedAt, ok: last.ok } : null,
    configured: {
      demo: process.env.DEMO_MODE !== 'false',
      ordersEnabled: process.env.ALLOW_ORDERS === 'true',
      gate: process.env.APP_PASSWORD ? 'on' : 'off',
      // A store password sealed with a different key cannot be opened; say it
      // here so an uptime probe catches it before the first order does.
      credentials: process.env.CREDENTIALS_KEY ? 'set' : 'missing',
    },
  });
}
