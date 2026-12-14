'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconChevronRight, IconActivity } from '@tabler/icons-react';
import type { ActivityRow } from '@/features/activity/server/activity';
import { clockTime } from '@/lib/format';
import { BADGE, TEXT, toneForLevel } from '@/lib/tones';
import { Pagination } from '@/components/ui/pagination';

const FILTERS = [
  { id: 'all', label: 'Everything' },
  { id: 'order', label: 'Orders' },
  { id: 'order_failed', label: 'Failures' },
  { id: 'config', label: 'Config' },
  { id: 'profile', label: 'Account' },
  { id: 'address', label: 'Addresses' },
  { id: 'sync', label: 'Sync' },
  { id: 'cron', label: 'Cron' },
] as const;

function dayKey(iso: string) {
  return iso.slice(0, 10);
}

/**
 * The activity stream. Rendered on the server and re-read on navigation —
 * there is no poller and no refresh button: leaving and coming back is the
 * refresh, and it keeps this page free of a timer that can lie about "live".
 */
export function LogsTable({ rows }: { rows: ActivityRow[] }) {
  const [filter, setFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;

  const shown = useMemo(() => (filter === 'all' ? rows : rows.filter((r) => r.kind === filter)), [rows, filter]);

  useEffect(() => setPage(1), [filter]);

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const visible = shown.slice((Math.min(page, pageCount) - 1) * PAGE_SIZE, Math.min(page, pageCount) * PAGE_SIZE);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.kind, (m.get(r.kind) ?? 0) + 1);
    return m;
  }, [rows]);

  return (
    <div className="rounded-lg border border-base-300 bg-base-100">
      <div className="flex flex-wrap items-center gap-2 border-b border-base-300 bg-base-200 px-3 py-2.5 sm:px-4">
        <IconActivity size={15} className="text-front-300" />
        <span className="text-[12px] text-front-100">
          {shown.length} {shown.length === 1 ? 'entry' : 'entries'}
        </span>
        <span className="text-[11px] text-front-300">·</span>
        <span className="text-[11px] text-front-300">
          {counts.size} {counts.size === 1 ? 'kind' : 'kinds'}
        </span>
        <span className="ml-auto text-[11px] text-front-300">newest first</span>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-base-300 px-3 py-2">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          const n = f.id === 'all' ? rows.length : (counts.get(f.id) ?? 0);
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
        <p className="px-4 py-10 text-center text-[12px] text-front-300">
          Nothing logged yet. Paste an order, save an address or run a sync — it lands here.
        </p>
      ) : (
        <ul className="max-h-[calc(100dvh-320px)] divide-y divide-base-300/50 overflow-y-auto">
          {visible.map((r, i) => {
            const prev = shown[i - 1];
            const newDay = !prev || dayKey(prev.at) !== dayKey(r.at);
            return (
              <li key={r.id} className="hover-row px-3 py-2 sm:px-4">
                {newDay ? (
                  <div className="mb-1.5 mt-1 text-[10px] uppercase tracking-[0.1em] text-front-300">
                    {new Date(r.at).toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short' })}
                  </div>
                ) : null}
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <time className="tabular shrink-0 text-[11px] text-front-300">{clockTime(r.at)}</time>
                  <span
                    className={`shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${
                      BADGE[toneForLevel(r.level)]
                    }`}
                  >
                    {r.kind.replace('_', ' ')}
                  </span>
                  <span className={`text-[12px] ${TEXT[toneForLevel(r.level)]}`}>{r.title}</span>
                </div>
                {r.detail ? (
                  <details className="group mt-0.5 pl-[52px]">
                    <summary className="flex cursor-pointer list-none items-center gap-1 text-[11px] text-front-300 hover:text-front-200">
                      <IconChevronRight size={11} className="transition-transform group-open:rotate-90" />
                      <span className="truncate">{r.detail.split('\n')[0]}</span>
                    </summary>
                    <pre className="mt-1 whitespace-pre-wrap break-words rounded-sm border border-base-300/60 bg-base-200 p-2 font-mono text-[11px] leading-5 text-front-200">
                      {r.detail}
                      {r.meta ? `\n\n${r.meta}` : ''}
                    </pre>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={shown.length} onChange={setPage} noun="entries" />
    </div>
  );
}
