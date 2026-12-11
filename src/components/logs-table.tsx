'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconRefresh, IconChevronRight, IconActivity } from '@tabler/icons-react';
import type { ActivityRow } from '@/lib/activity';
import { clockTime } from '@/lib/format';
import { useNow } from '@/lib/use-now';

const FILTERS = [
  { id: 'all', label: 'Everything' },
  { id: 'order', label: 'Orders' },
  { id: 'order_failed', label: 'Failures' },
  { id: 'config', label: 'Config' },
  { id: 'profile', label: 'Profiles' },
  { id: 'address', label: 'Addresses' },
  { id: 'sync', label: 'Sync' },
] as const;

const TONE: Record<string, string> = {
  info: 'border-base-300 text-front-200',
  success: 'border-success/40 text-success',
  warning: 'border-warning/40 text-warning',
  danger: 'border-danger/40 text-danger',
};

const KIND_TONE: Record<string, string> = {
  order: 'text-primary-500',
  order_failed: 'text-danger',
  config: 'text-front-200',
  profile: 'text-front-200',
  address: 'text-front-200',
  sync: 'text-info',
  auth: 'text-warning',
};

function dayKey(iso: string) {
  return iso.slice(0, 10);
}

/** Interval between automatic refreshes — the brief asked for once a minute. */
const POLL_MS = 60_000;

export function LogsTable({ initial, cursor: initialCursor }: { initial: ActivityRow[]; cursor: number }) {
  const [rows, setRows] = useState<ActivityRow[]>(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [filter, setFilter] = useState<string>('all');
  const [live, setLive] = useState(true);
  const [lastAt, setLastAt] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Set<number>>(new Set());
  const now = useNow(1000);
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;

  const pull = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/logs?since=${cursorRef.current}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { rows: ActivityRow[]; cursor: number };
      if (data.rows.length) {
        setRows((prev) => [...data.rows.reverse(), ...prev].slice(0, 400));
        setFlash(new Set(data.rows.map((r) => r.id)));
        setCursor(data.cursor);
        window.setTimeout(() => setFlash(new Set()), 1600);
      }
      setLastAt(Date.now());
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => void pull(), POLL_MS);
    return () => window.clearInterval(id);
  }, [live, pull]);

  // Stamp the first poll from the client only — a server-rendered "0s ago" is a
  // lie that React would then have to reconcile.
  useEffect(() => setLastAt(Date.now()), []);

  const shown = useMemo(() => (filter === 'all' ? rows : rows.filter((r) => r.kind === filter)), [rows, filter]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.kind, (m.get(r.kind) ?? 0) + 1);
    return m;
  }, [rows]);

  const ago = lastAt && now ? Math.max(0, Math.round((now - lastAt) / 1000)) : null;

  return (
    <div className="rounded-lg border border-base-300 bg-base-100">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-base-300 bg-base-200 px-3 py-2.5 sm:px-4">
        <IconActivity size={15} className="text-front-300" />
        <span className="text-[12px] text-front-100">
          {shown.length} {shown.length === 1 ? 'entry' : 'entries'}
        </span>
        <span className="text-[11px] text-front-300">·</span>
        <span className="text-[11px] text-front-300">
          {counts.size} {counts.size === 1 ? 'kind' : 'kinds'}
        </span>

        <span className="ml-auto flex items-center gap-3">
          <span className="tabular text-[11px] text-front-300">
            {busy ? 'updating…' : !live ? 'paused' : ago === null ? 'live' : `updated ${ago}s ago`}
          </span>
          <button
            type="button"
            onClick={() => void pull()}
            className="flex items-center gap-1.5 rounded-md border border-base-300 px-2 py-1 text-[11px] text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
          >
            <IconRefresh size={12} className={busy ? 'animate-spin' : ''} />
            refresh
          </button>
          <button
            type="button"
            onClick={() => setLive((v) => !v)}
            aria-pressed={live}
            className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors ${
              live ? 'border-success/40 text-success' : 'border-base-300 text-front-300 hover:text-front-100'
            }`}
          >
            <span className={`size-1.5 rounded-full ${live ? 'bg-success animate-pulse' : 'bg-front-300'}`} />
            {live ? 'live' : 'paused'}
          </button>
        </span>
      </div>

      {/* filters */}
      <div className="flex flex-wrap items-center gap-1 border-b border-base-300 px-3 py-2">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          const n = f.id === 'all' ? rows.length : (counts.get(f.id) ?? 0);
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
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

      {/* rows */}
      {shown.length === 0 ? (
        <p className="px-4 py-10 text-center text-[12px] text-front-300">
          Nothing logged yet. Paste an order, save a profile or run a sync — it lands here.
        </p>
      ) : (
        <ul className="max-h-[calc(100dvh-320px)] divide-y divide-base-300/50 overflow-y-auto">
          {shown.map((r, i) => {
            const prev = shown[i - 1];
            const newDay = !prev || dayKey(prev.at) !== dayKey(r.at);
            return (
              <li
                key={r.id}
                className={`hover-row px-3 py-2 sm:px-4 ${flash.has(r.id) ? 'bg-primary-500/[0.07]' : ''}`}
              >
                {newDay ? (
                  <div className="mb-1.5 mt-1 text-[10px] uppercase tracking-[0.1em] text-front-300">
                    {new Date(r.at).toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short' })}
                  </div>
                ) : null}
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <time className="tabular shrink-0 text-[11px] text-front-300">{clockTime(r.at)}</time>
                  <span
                    className={`shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${
                      TONE[r.level] ?? TONE.info
                    }`}
                  >
                    {r.kind.replace('_', ' ')}
                  </span>
                  <span className={`text-[12px] ${KIND_TONE[r.kind] ?? 'text-front-100'}`}>{r.title}</span>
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
    </div>
  );
}
