import Link from 'next/link';
import { IconAlertTriangle, IconBell } from '@tabler/icons-react';
import { BADGE, toneForKind } from '@/lib/tones';
import { money, timeAgo } from '@/lib/format';
import type { Notification } from '@/features/notifications/server/notifications';

const STATUS_TONE: Record<string, string> = {
  pending: 'bg-primary-500',
  packed: 'bg-info',
  shipped: 'bg-success',
  received: 'bg-success',
  cancelled: 'bg-danger',
};

export function OrderPipeline({
  statuses,
  counts,
  total,
}: {
  statuses: readonly string[];
  counts: (status: string) => number;
  total: number;
}) {
  return (
    <div className="rounded-xl border border-base-300 bg-base-200 p-4 lg:col-span-2">
      <div className="mb-1 flex items-baseline justify-between">
        <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Order pipeline</h2>
        <span className="tabular text-[11px] text-front-300">{total} total</span>
      </div>
      <p className="mb-3 text-[11px] text-front-300">Share of all mirrored orders, by current status.</p>
      <ul className="space-y-2.5">
        {statuses.map((status) => {
          const n = counts(status);
          const pct = total ? Math.round((n / total) * 100) : 0;
          return (
            <li key={status} className="grid grid-cols-[74px_1fr_66px] items-center gap-3">
              <span className="text-[12px] capitalize text-front-200">{status}</span>
              <span className="h-2 overflow-hidden rounded-full bg-base-300">
                <span
                  className={`block h-full rounded-full ${STATUS_TONE[status] ?? 'bg-primary-500'}`}
                  style={{ width: `${n === 0 ? 0 : Math.max(pct, 3)}%` }}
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
  );
}

export function FulfilmentPanel({
  inTransit,
  delivered,
  paidTotal,
  average,
  trackingCoverage,
}: {
  inTransit: number;
  delivered: number;
  paidTotal: number;
  average: number;
  trackingCoverage: number;
}) {
  return (
    <div className="rounded-xl border border-base-300 bg-base-200 p-4">
      <h2 className="mb-3 text-[12px] uppercase tracking-[0.09em] text-front-200">Fulfilment</h2>
      <dl className="space-y-2.5 text-[12px]">
        <div className="flex items-baseline justify-between">
          <dt className="text-front-200">In transit</dt>
          <dd className="tabular text-info">{inTransit}</dd>
        </div>
        <div className="flex items-baseline justify-between">
          <dt className="text-front-200">Delivered</dt>
          <dd className="tabular text-success">{delivered}</dd>
        </div>
        <div className="mt-1 flex items-baseline justify-between border-t border-base-300/60 pt-2.5">
          <dt className="text-front-200">Paid value (live orders)</dt>
          <dd className="tabular">{money(paidTotal)}</dd>
        </div>
        <div className="flex items-baseline justify-between">
          <dt className="text-front-200">Average paid order</dt>
          <dd className="tabular">{money(average)}</dd>
        </div>
        <div className="flex items-baseline justify-between">
          <dt className="text-front-200">Tracking coverage</dt>
          <dd className="tabular">{trackingCoverage}%</dd>
        </div>
      </dl>
    </div>
  );
}

export function EventsFeed({ events, unread }: { events: Notification[]; unread: number }) {
  return (
    <section id="events" className="mt-4 overflow-hidden rounded-xl border border-base-300 bg-base-200">
      <header className="flex flex-wrap items-center gap-2 border-b border-base-300 px-4 py-2.5">
        <IconBell size={15} className="text-front-300" />
        <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Events</h2>
        {unread > 0 ? (
          <span className="tabular rounded-full border border-primary-400/50 bg-primary-500/10 px-1.5 py-0.5 text-[10px] leading-none text-primary-500">
            {unread} new
          </span>
        ) : null}
        <Link
          href="/notifications"
          className="ml-auto text-[11px] text-front-300 underline-offset-2 hover:text-front-100 hover:underline"
        >
          all notifications →
        </Link>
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
              className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2.5 ${
                e.readAt ? '' : 'bg-primary-500/[0.04]'
              }`}
            >
              <span
                className={`size-1.5 shrink-0 self-center rounded-full ${e.readAt ? '' : 'bg-primary-500'}`}
                aria-hidden
              />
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
  );
}
