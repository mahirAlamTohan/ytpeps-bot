export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { sql } from 'drizzle-orm';
import {
  IconPackage,
  IconReceipt2,
  IconTruck,
  IconClockHour4,
  IconArrowUpRight,
  IconAlertTriangle,
  IconBell,
} from '@tabler/icons-react';
import { db } from '@/lib/db';
import { orders, products } from '@/lib/db/schema';
import { listNotifications, unreadCount } from '@/lib/notifications';
import { activeProfile } from '@/lib/profiles';
import { LatestEvent } from '@/components/latest-event';
import { money, timeAgo } from '@/lib/format';
import { BADGE, toneForKind } from '@/lib/tones';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const STATUSES = ['pending', 'packed', 'shipped', 'received', 'cancelled'] as const;

function Kpi({
  value,
  label,
  hint,
  icon: Icon,
  href,
  target,
  delta,
}: {
  value: string | number;
  label: string;
  hint: string;
  icon: React.ComponentType<{ size?: number; stroke?: number; className?: string }>;
  href?: string;
  target?: string;
  delta?: number;
}) {
  const body = (
    <div className="group flex flex-col gap-3 rounded-lg border border-base-300 bg-base-200 p-4 transition-colors hover:border-primary-400/60">
      <div className="flex items-start justify-between">
        <span className="text-front-300">
          <Icon size={16} stroke={1.75} />
        </span>
        {delta && delta > 0 ? (
          <span className="tabular animate-[pop-in_160ms_ease-out] rounded-full border border-success/40 bg-success/10 px-1.5 py-0.5 text-[10px] leading-none text-success">
            +{delta} today
          </span>
        ) : href ? (
          <IconArrowUpRight size={14} className="text-front-300 opacity-0 transition-opacity group-hover:opacity-100" />
        ) : null}
      </div>
      <div>
        <p className="tabular text-[28px] leading-none tracking-tight">{value}</p>
        <p className="mt-2 text-[12px] text-front-200">{label}</p>
      </div>
    </div>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {href ? (
          <Link target={target} href={href}>
            {body}
          </Link>
        ) : (
          body
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom">{hint}</TooltipContent>
    </Tooltip>
  );
}

export default function Dashboard() {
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

  // "what happened today" — the +N badges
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
  const latest = events[0] ?? null;
  const unread = unreadCount();

  const avg = paidOrders ? paidTotal / paidOrders : 0;
  const inTransit = statusCount('shipped');
  const delivered = statusCount('received');

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pt-6">
      <LatestEvent event={latest} />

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
        <Kpi
          value={productCount}
          label="Products"
          hint="Catalogue rows in the local SQLite mirror, refreshed by the cron sync."
          icon={IconPackage}
        />
        <Kpi
          value={orderCount}
          label="Orders"
          hint="Every order the store has returned for this account, priced and tracked."
          icon={IconReceipt2}
          href="/orders"
          delta={ordersToday}
        />
        <Kpi
          value={trackedCount}
          label="With tracking"
          hint="A tracking number only exists once a parcel has actually shipped."
          icon={IconTruck}
          href="/orders"
          delta={trackingToday}
        />
        <Kpi
          value={unpaid}
          label="Awaiting payment"
          hint="Pending orders with an unpaid balance. Payment happens on ytpeps.com."
          icon={IconClockHour4}
          href="https://ytpeps.com/orders"
          target="_blank"
          delta={awaitingToday}
        />
      </section>

      <section className="mt-4 grid gap-3 lg:grid-cols-3">
        <div className="rounded-lg border border-base-300 bg-base-200 p-4 lg:col-span-2">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Order pipeline</h2>
            <span className="tabular text-[11px] text-front-300">{orderCount} total</span>
          </div>
          <p className="mb-2 text-[11px] text-front-300">
            Newest first by status · % of all mirrored orders
          </p>
          <ul className="space-y-2">
            {STATUSES.map((s) => {
              const n = statusCount(s);
              const pct = orderCount ? Math.round((n / orderCount) * 100) : 0;
              return (
                <li key={s} className="grid grid-cols-[80px_1fr_64px] items-center gap-3">
                  <span className="text-[11px] text-front-200">{s}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-base-300">
                    <span
                      className={`block h-full rounded-full ${
                        s === 'cancelled'
                          ? 'bg-danger'
                          : s === 'shipped' || s === 'received'
                            ? 'bg-success'
                            : s === 'packed'
                              ? 'bg-info'
                              : 'bg-primary-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </span>
                  <span className="tabular text-right text-[11px] text-front-300">
                    {n} · {pct}%
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-lg border border-base-300 bg-base-200 p-4">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Fulfilment</h2>
          </div>
          <dl className="space-y-3 text-[12px]">
            <div className="flex items-baseline justify-between">
              <dt className="text-front-200">In transit</dt>
              <dd className="tabular text-info">{inTransit}</dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-front-200">Delivered</dt>
              <dd className="tabular text-success">{delivered}</dd>
            </div>
            <div className="flex items-baseline justify-between border-t border-base-300/60 pt-3">
              <dt className="text-front-200">Paid value (live orders)</dt>
              <dd className="tabular">{money(paidTotal)}</dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-front-200">Average paid order</dt>
              <dd className="tabular">{money(avg)}</dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-front-200">Tracking coverage</dt>
              <dd className="tabular">{orderCount ? Math.round((trackedCount / orderCount) * 100) : 0}%</dd>
            </div>
          </dl>
        </div>
      </section>

      <section id="events" className="mt-4 rounded-lg border border-base-300 bg-base-200">
        <header className="flex flex-wrap items-center gap-2 border-b border-base-300 px-4 py-2.5">
          <IconBell size={15} className="text-front-300" />
          <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Events</h2>
          {unread > 0 ? (
            <span className="tabular rounded-full border border-primary-400/50 bg-primary-500/10 px-1.5 py-0.5 text-[10px] leading-none text-primary-500">
              {unread} new
            </span>
          ) : null}
          <span className="ml-auto flex items-center gap-3">
            <Link
              href="/notifications"
              className="text-[11px] text-front-300 underline-offset-2 hover:text-front-100 hover:underline"
            >
              all notifications →
            </Link>
          </span>
        </header>

        {events.length === 0 ? (
          <p className="px-4 py-8 text-center text-[12px] text-front-300">
            Nothing has happened yet. Tracking numbers, status changes and cancellations land here.
          </p>
        ) : (
          <ul className="divide-y divide-base-300/60">
            {events.map((e) => (
              <li
                key={e.id}
                className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2 ${e.readAt ? '' : 'bg-primary-500/[0.04]'}`}
              >
                {!e.readAt ? (
                  <span className="size-1.5 shrink-0 self-center rounded-full bg-primary-500" />
                ) : (
                  <span className="size-1.5 shrink-0" />
                )}
                <span
                  className={`shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${
                    BADGE[toneForKind(e.kind, e.level)]
                  }`}
                >
                  {e.kind}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px] text-front-100">
                  {e.href ? (
                    <Link href={e.href} className="underline-offset-2 hover:underline">
                      {e.title}
                    </Link>
                  ) : (
                    e.title
                  )}
                  {e.detail ? <span className="ml-2 text-[11px] text-front-300">{e.detail}</span> : null}
                </span>
                <span className="tabular shrink-0 text-[11px] text-front-300" title={new Date(e.at).toLocaleString()}>
                  {timeAgo(e.at)}
                </span>
                {e.level === 'danger' ? <IconAlertTriangle size={12} className="shrink-0 text-danger" /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
