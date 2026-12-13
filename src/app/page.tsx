export const dynamic = 'force-dynamic';

import { sql } from 'drizzle-orm';
import { IconPackage, IconReceipt2, IconTruck, IconClockHour4 } from '@tabler/icons-react';
import { db } from '@/lib/db';
import { orders, products } from '@/lib/db/schema';
import { activeProfile } from '@/features/store/server/profiles';
import { listNotifications, unreadCount } from '@/features/notifications/server/notifications';
import { KpiTile } from '@/features/dashboard/components/kpi-tile';
import { EventsFeed, FulfilmentPanel, OrderPipeline } from '@/features/dashboard/components/dashboard-panels';
import { LatestEvent } from '@/components/shell/latest-event';

const STATUSES = ['pending', 'packed', 'shipped', 'received', 'cancelled'] as const;

export default function DashboardPage() {
  const count = (where?: ReturnType<typeof sql>) =>
    db
      .select({ n: sql<number>`count(*)` })
      .from(orders)
      .where(where)
      .get()?.n ?? 0;

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const todayIso = dayStart.toISOString();

  const productCount =
    db
      .select({ n: sql<number>`count(*)` })
      .from(products)
      .get()?.n ?? 0;
  const orderCount = count();
  const trackedCount = count(sql`tracking_no is not null`);
  const unpaid = count(sql`payment_status = 'unpaid' and status != 'cancelled'`);
  // Money figures only ever count orders that are actually paid and still alive;
  // mixing every order into the average made it a meaningless number.
  const paidOrders = count(sql`payment_status = 'paid' and status != 'cancelled'`);
  const paidTotal =
    db
      .select({ n: sql<number>`coalesce(sum(total),0)` })
      .from(orders)
      .where(sql`payment_status = 'paid' and status != 'cancelled'`)
      .get()?.n ?? 0;
  const account = activeProfile();

  const ordersToday = count(sql`created_at_api >= ${todayIso}`);
  const trackingToday = count(sql`shipped_at >= ${todayIso} and tracking_no is not null`);
  const awaitingToday = count(
    sql`created_at_api >= ${todayIso} and payment_status = 'unpaid' and status != 'cancelled'`,
  );

  const byStatus = db
    .select({ status: orders.status, n: sql<number>`count(*)` })
    .from(orders)
    .groupBy(orders.status)
    .all();
  const statusCount = (s: string) => byStatus.find((r) => r.status === s)?.n ?? 0;

  const events = listNotifications(8);
  const unread = unreadCount();

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pt-6">
      <LatestEvent event={events[0] ?? null} />

      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-[12px] text-front-200">
            Live counts from the mirror. Alerts land here whenever the store changes something behind your back.
          </p>
        </div>
        <span className={`text-[11px] ${account ? 'text-front-200' : 'text-warning'}`}>
          {account ? `ordering as ${account.label}` : 'no store account connected'}
        </span>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          value={productCount}
          label="Products"
          hint="Catalogue rows in the local SQLite mirror, refreshed by the sync."
          icon={IconPackage}
        />
        <KpiTile
          value={orderCount}
          label="Orders"
          hint="Every order the store has returned for this account, priced and tracked."
          icon={IconReceipt2}
          href="/orders"
          delta={ordersToday}
        />
        <KpiTile
          value={trackedCount}
          label="With tracking"
          hint="A tracking number only exists once a parcel has actually shipped."
          icon={IconTruck}
          href="/orders"
          delta={trackingToday}
        />
        <KpiTile
          value={unpaid}
          label="Awaiting payment"
          hint="Pending orders with an unpaid balance. Payment happens on ytpeps.com."
          icon={IconClockHour4}
          href="/orders"
          delta={awaitingToday}
        />
      </section>

      <section className="mt-3 grid gap-3 lg:grid-cols-3">
        <OrderPipeline statuses={STATUSES} counts={statusCount} total={orderCount} />
        <FulfilmentPanel
          inTransit={statusCount('shipped')}
          delivered={statusCount('received')}
          paidTotal={paidTotal}
          average={paidOrders ? paidTotal / paidOrders : 0}
          trackingCoverage={orderCount ? Math.round((trackedCount / orderCount) * 100) : 0}
        />
      </section>

      <EventsFeed events={events} unread={unread} />
    </main>
  );
}
