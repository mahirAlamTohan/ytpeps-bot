'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { IconCheck } from '@tabler/icons-react';
import { markReadAction } from '@/app/actions';
import { clockTime, timeAgoAt } from '@/lib/format';
import { useNow } from '@/lib/use-now';

type NotificationRow = {
  id: number;
  at: string;
  kind: string;
  level: string;
  title: string;
  detail: string | null;
  href: string | null;
  orderNo: string | null;
  readAt: string | null;
};

const TONE: Record<string, string> = {
  success: 'border-success/40 text-success',
  warning: 'border-warning/40 text-warning',
  danger: 'border-danger/40 text-danger',
  info: 'border-base-300 text-front-300',
};

const FILTERS = [
  { id: 'all', label: 'Everything' },
  { id: 'unread', label: 'Unread' },
  { id: 'tracking', label: 'Tracking' },
  { id: 'status', label: 'Status' },
  { id: 'rejected', label: 'Cancelled' },
  { id: 'sync', label: 'Sync' },
] as const;

/** The list behind the bell. Per-row and bulk mark-read, same data as the bell. */
export function NotificationsList({ rows }: { rows: NotificationRow[] }) {
  const [filter, setFilter] = useState<string>('all');
  const now = useNow(30_000);

  const shown = useMemo(() => {
    if (filter === 'all') return rows;
    if (filter === 'unread') return rows.filter((r) => !r.readAt);
    return rows.filter((r) => r.kind === filter);
  }, [rows, filter]);

  const counts = useMemo(() => {
    const byKind = new Map<string, number>();
    for (const r of rows) byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + 1);
    return { unread: rows.filter((r) => !r.readAt).length, byKind };
  }, [rows]);

  return (
    <div className="rounded-lg border border-base-300 bg-base-100">
      <div className="flex flex-wrap items-center gap-1 border-b border-base-300 px-3 py-2">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          const n = f.id === 'all' ? rows.length : f.id === 'unread' ? counts.unread : (counts.byKind.get(f.id) ?? 0);
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={active}
              className={`rounded-md px-2 py-1 text-[11px] transition-colors ${
                active ? 'bg-base-300 text-front-100' : 'text-front-300 hover:bg-base-200 hover:text-front-200'
              }`}
            >
              {f.label}
              <span className="tabular ml-1.5 text-[10px] opacity-60">{n}</span>
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <p className="px-4 py-12 text-center text-[12px] text-front-300">
          {rows.length === 0
            ? 'Nothing yet. Tracking numbers, status changes and cancellations land here.'
            : 'Nothing in this filter.'}
        </p>
      ) : (
        <ul className="divide-y divide-base-300/60">
          {shown.map((n) => (
            <li
              key={n.id}
              className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2.5 ${n.readAt ? '' : 'bg-primary-500/[0.04]'}`}
            >
              {!n.readAt ? (
                <span className="size-1.5 shrink-0 self-center rounded-full bg-primary-500" />
              ) : (
                <span className="size-1.5 shrink-0" />
              )}
              <span
                className={`shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${
                  TONE[n.level] ?? TONE.info
                }`}
              >
                {n.kind}
              </span>
              <span className={`min-w-0 flex-1 text-[12px] ${n.readAt ? 'text-front-200' : 'text-front-100'}`}>
                {n.href ? (
                  <Link href={n.href} className="underline-offset-2 hover:underline">
                    {n.title}
                  </Link>
                ) : (
                  n.title
                )}
                {n.detail ? <span className="block text-[11px] text-front-300">{n.detail}</span> : null}
              </span>
              <span className="tabular shrink-0 text-[11px] text-front-300" title={new Date(n.at).toLocaleString()}>
                {now ? timeAgoAt(n.at, now) : clockTime(n.at)}
              </span>
              {n.readAt ? (
                <span className="flex w-[74px] shrink-0 items-center justify-end gap-1 text-[10px] text-front-300">
                  <IconCheck size={10} />
                  read
                </span>
              ) : (
                <form action={markReadAction} className="w-[74px] shrink-0 text-right">
                  <input type="hidden" name="id" value={n.id} />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-md border border-base-300 px-1.5 py-0.5 text-[10px] text-front-300 transition-colors hover:border-primary-400 hover:text-front-100"
                  >
                    <IconCheck size={10} />
                    mark read
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
