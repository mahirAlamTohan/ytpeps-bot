'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { IconSearch, IconTruck, IconCopy, IconCheck, IconX, IconEye, IconBan } from '@tabler/icons-react';
import { cancelOrder } from '@/features/orders/server/order-actions';
import { money } from '@/lib/format';
import { OrderDetailDialog } from '@/features/orders/components/order-detail';
import { Pagination } from '@/components/ui/pagination';
import { Spinner } from '@/components/ui/spinner';

export type OrderRow = {
  id: number;
  orderNo: string;
  status: string;
  paymentStatus: string;
  createdAtApi: string | null;
  profileLabel: string | null;
  recipientName: string | null;
  total: number;
  trackingNo: string | null;
  carrier: string | null;
  lineCount: number;
  units: number;
  lines: { sku: string | null; name: string; quantity: number; lineTotal: number }[];
};

const FILTERS = ['all', 'pending', 'packed', 'shipped', 'received', 'cancelled'] as const;

const STATUS_TONE: Record<string, string> = {
  pending: 'border-warning/40 bg-warning-bg text-warning',
  packed: 'border-info/40 bg-info-bg text-info',
  shipped: 'border-success/40 bg-success-bg text-success',
  received: 'border-success/40 bg-success-bg text-success',
  cancelled: 'border-danger/40 bg-danger-bg text-danger',
};

export function OrdersTable({ rows, total }: { rows: OrderRow[]; total: number }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [openId, setOpenId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [pendingCancel, setPendingCancel] = useState<number | null>(null);
  const [statusOverride, setStatusOverride] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [, startTransition] = useTransition();
  const PAGE_SIZE = 25;
  const router = useRouter();

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) {
      const status = statusOverride[r.id] ?? r.status;
      map.set(status, (map.get(status) ?? 0) + 1);
    }
    return map;
  }, [rows, statusOverride]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((r) => {
      const status = statusOverride[r.id] ?? r.status;
      if (filter !== 'all' && status !== filter) return false;
      if (!needle) return true;
      return (
        r.orderNo.toLowerCase().includes(needle) ||
        (r.recipientName ?? '').toLowerCase().includes(needle) ||
        (r.trackingNo ?? '').toLowerCase().includes(needle) ||
        r.lines.some((l) => (l.sku ?? '').toLowerCase().includes(needle))
      );
    });
  }, [rows, query, filter, statusOverride]);

  useEffect(() => setPage(1), [query, filter]);

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const visible = shown.slice((Math.min(page, pageCount) - 1) * PAGE_SIZE, Math.min(page, pageCount) * PAGE_SIZE);

  const copyTracking = async (row: OrderRow) => {
    if (!row.trackingNo) return;
    try {
      await navigator.clipboard.writeText(row.trackingNo);
      setCopied(row.id);
      setTimeout(() => setCopied(null), 1400);
    } catch {
      setNotice({ kind: 'err', text: 'Clipboard is blocked by the browser.' });
    }
  };

  const doCancel = (row: OrderRow) => {
    setConfirmId(null);
    setPendingCancel(row.id);
    // Optimistic: the row reads as cancelled immediately; a failure puts it back.
    setStatusOverride((o) => ({ ...o, [row.id]: 'cancelled' }));
    void cancelOrder(row.id)
      .then((res) => {
        setPendingCancel(null);
        if (!res.ok) {
          setStatusOverride((o) => Object.fromEntries(Object.entries(o).filter(([k]) => Number(k) !== row.id)));
          setNotice({ kind: 'err', text: res.message });
          return;
        }
        setNotice({ kind: 'ok', text: res.message });
        startTransition(() => router.refresh());
      })
      .catch((err: unknown) => {
        setPendingCancel(null);
        setStatusOverride((o) => Object.fromEntries(Object.entries(o).filter(([k]) => Number(k) !== row.id)));
        setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Cancel failed.' });
      });
  };

  return (
    <div className="overflow-hidden rounded-xl border border-base-300 bg-base-100">
      <div className="flex flex-wrap items-center gap-2 border-b border-base-300 bg-base-200/70 px-3 py-2.5">
        <div className="flex items-center gap-1.5 rounded-md border border-base-300 bg-base-100 px-2">
          <IconSearch size={13} className="text-front-300" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Order no, recipient, SKU, tracking…"
            aria-label="Search orders"
            className="h-7 w-[240px] bg-transparent text-[12px] text-front-100 outline-none placeholder:text-front-300/80"
          />
          {query ? (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="text-front-300">
              <IconX size={12} />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {FILTERS.map((f) => {
            const n = f === 'all' ? rows.length : (counts.get(f) ?? 0);
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
                className={`rounded-md px-2 py-1 text-[11px] capitalize transition-colors ${
                  filter === f ? 'bg-base-300 text-front-100' : 'text-front-300 hover:bg-base-300/60 hover:text-front-200'
                }`}
              >
                {f}
                <span className="tabular ml-1.5 text-[10px] opacity-60">{n}</span>
              </button>
            );
          })}
        </div>

        <span className="tabular ml-auto text-[11px] text-front-300">
          {shown.length === rows.length ? `${rows.length} orders` : `${shown.length} of ${rows.length}`}
          {total > rows.length ? ` · latest ${rows.length}` : ''}
        </span>
      </div>

      {notice ? (
        <div
          className={`flex items-center gap-2 border-b border-base-300 px-3 py-2 text-[11px] ${
            notice.kind === 'ok' ? 'bg-success/[0.06] text-success' : 'bg-danger/[0.06] text-danger'
          }`}
        >
          {notice.text}
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
            className="ml-auto text-front-300 hover:text-front-100"
          >
            <IconX size={12} />
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Orders table, scrolls horizontally">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-base-200/40">
            <tr className="border-b border-base-300">
              {['Order', 'Placed', 'Profile', 'Status', 'Payment', 'Recipient', 'Lines / units', 'Total', 'Tracking', ''].map(
                (h) => (
                  <th key={h} className="px-3 py-2 font-normal">
                    <span className="micro">{h}</span>
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-12 text-center text-[12px] text-front-300">
                  {rows.length === 0
                    ? 'No orders mirrored yet. Connect the store account, then run a sync from Settings.'
                    : 'Nothing matches that search.'}
                </td>
              </tr>
            ) : (
              visible.map((o) => {
                const status = statusOverride[o.id] ?? o.status;
                const cancellable = status === 'pending' && o.paymentStatus === 'unpaid';
                return (
                  <tr key={o.id} className="group border-b border-base-300/70 align-middle hover:bg-base-200/30">
                    <td className="whitespace-nowrap px-3 py-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setOpenId(o.id)}
                          className="tabular text-left text-front-100 underline-offset-2 hover:text-primary-500 hover:underline"
                        >
                          {o.orderNo}
                        </button>
                        {cancellable ? (
                          confirmId === o.id ? (
                            <span className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => doCancel(o)}
                                className="rounded border border-danger/50 bg-danger/[0.08] px-1.5 py-0.5 text-[10px] text-danger"
                              >
                                yes, cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmId(null)}
                                className="text-[10px] text-front-300 hover:text-front-100"
                              >
                                no
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmId(o.id)}
                              aria-label={`Cancel order ${o.orderNo}`}
                              title="Cancel this order at the store"
                              className="flex items-center gap-1 rounded border border-base-300 px-1.5 py-0.5 text-[10px] text-front-300 transition-colors hover:border-danger/50 hover:text-danger"
                            >
                              {pendingCancel === o.id ? <Spinner size={10} /> : <IconBan size={11} />}
                              cancel
                            </button>
                          )
                        ) : null}
                      </div>
                    </td>
                    <td className="tabular whitespace-nowrap px-3 py-2 text-front-300">
                      {(o.createdAtApi ?? '').slice(0, 10) || '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-front-200">{o.profileLabel ?? '—'}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] ${
                          STATUS_TONE[status] ?? 'border-base-300 text-front-200'
                        }`}
                      >
                        {status}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span className={`text-[11px] ${o.paymentStatus === 'paid' ? 'text-success' : 'text-warning'}`}>
                        {o.paymentStatus}
                      </span>
                    </td>
                    <td className="max-w-[180px] px-3 py-2 text-front-200">
                      <span className="line-clamp-1" title={o.recipientName ?? undefined}>
                        {o.recipientName ?? '—'}
                      </span>
                    </td>
                    <td className="tabular whitespace-nowrap px-3 py-2 text-front-200" title={o.lines.map((l) => `${l.sku ?? l.name} × ${l.quantity}`).join('\n')}>
                      {o.lineCount} / {o.units}
                    </td>
                    <td className="tabular whitespace-nowrap px-3 py-2 text-right text-front-100">{money(o.total)}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {o.trackingNo ? (
                        <span className="inline-flex items-center gap-1.5">
                          <IconTruck size={12} className="shrink-0 text-primary-500" />
                          <span className="tabular max-w-[130px] truncate text-[11px] text-primary-500" title={o.trackingNo}>
                            {o.trackingNo}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              void copyTracking(o);
                            }}
                            aria-label="Copy tracking number"
                            className="text-front-300 opacity-0 transition-opacity hover:text-front-100 group-hover:opacity-100"
                          >
                            {copied === o.id ? <IconCheck size={12} className="text-success" /> : <IconCopy size={12} />}
                          </button>
                        </span>
                      ) : (
                        <span className="text-front-300" title="Issued when the parcel is shipped">
                          —
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setOpenId(o.id)}
                        aria-label={`Details for ${o.orderNo}`}
                        className="grid size-7 place-items-center rounded-md border border-transparent text-front-300 transition-colors hover:border-base-300 hover:text-front-100"
                      >
                        <IconEye size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} pageSize={PAGE_SIZE} total={shown.length} onChange={setPage} noun="orders" />

      <OrderDetailDialog orderId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
