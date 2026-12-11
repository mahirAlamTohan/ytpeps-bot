export const dynamic = 'force-dynamic';

import { desc, sql } from 'drizzle-orm';
import { IconTruck, IconPackage, IconClockHour4, IconBan, IconInbox } from '@tabler/icons-react';
import { db } from '@/lib/db';
import { orders, orderItems, profiles } from '@/lib/db/schema';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { CancelOrder } from '@/components/cancel-order';

const TONE: Record<
  string,
  { text: string; bg: string; icon: React.ComponentType<{ size?: number; stroke?: number }> }
> = {
  cancelled: { text: 'text-danger', bg: 'bg-danger-bg', icon: IconBan },
  shipped: { text: 'text-success', bg: 'bg-success-bg', icon: IconTruck },
  received: { text: 'text-success', bg: 'bg-success-bg', icon: IconInbox },
  packed: { text: 'text-info', bg: 'bg-info-bg', icon: IconPackage },
  pending: { text: 'text-warning', bg: 'bg-warning-bg', icon: IconClockHour4 },
};

function Status({ value }: { value: string }) {
  const tone = TONE[value] ?? { text: 'text-front-200', bg: 'bg-base-300', icon: IconClockHour4 };
  const Icon = tone.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md ${tone.bg} px-2 py-1 text-[11px] ${tone.text}`}>
      <Icon size={12} stroke={2} />
      {value}
    </span>
  );
}

export default async function OrdersPage() {
  // Bounded read: the table is the working set, not the archive.
  const LIMIT = 500;
  const rows = db.select().from(orders).orderBy(desc(orders.id)).limit(LIMIT).all();
  const total =
    db
      .select({ n: sql<number>`count(*)` })
      .from(orders)
      .get()?.n ?? rows.length;
  const items = db.select().from(orderItems).all();
  const byOrder = items.reduce<Record<number, typeof items>>((acc, i) => {
    (acc[i.orderId] ??= []).push(i);
    return acc;
  }, {});
  const profileRows = db.select().from(profiles).all();
  // Prefer the label recorded when the order was placed: it survives the profile
  // being deleted, which is exactly when you still need to know who placed it.
  const danglingProfile = (id: number | null) => (id ? `#${id} (removed)` : '—');
  const profileName = (id: number | null, stored: string | null) => {
    if (stored) return stored;
    if (!id) return '—';
    return profileRows.find((p) => p.id === id)?.label ?? danglingProfile(id);
  };

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Orders</h1>
          <p className="mt-1 text-[12px] text-front-200">
            Every order the store has returned, with its lines, recipient and tracking. Payment and cancellation happen
            on ytpeps.com.
          </p>
        </div>
        <span className="tabular text-[11px] text-front-300">
          {total > rows.length ? `latest ${rows.length} of ${total} orders` : `${rows.length} orders`}
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-base-300">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Orders table, scrolls horizontally">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-base-200">
              <tr className="border-b border-base-300">
                <th className="px-4 py-2 font-normal">
                  <span className="micro">Order</span>
                </th>
                <th className="px-3 py-2 font-normal">
                  <span className="micro">Placed</span>
                </th>
                <th className="px-3 py-2 font-normal">
                  <span className="micro">Profile</span>
                </th>
                <th className="px-3 py-2 font-normal">
                  <span className="micro">Status</span>
                </th>
                <th className="px-3 py-2 font-normal">
                  <span className="micro">Payment</span>
                </th>
                <th className="px-3 py-2 font-normal">
                  <span className="micro">Recipient</span>
                </th>
                <th className="px-3 py-2 font-normal">
                  <span className="micro">Lines</span>
                </th>
                <th className="px-3 py-2 text-right font-normal">
                  <span className="micro">Total</span>
                </th>
                <th className="px-4 py-2 font-normal">
                  <span className="micro">Tracking</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-front-300">
                    No orders mirrored yet. Run the sync once the store login is configured.
                  </td>
                </tr>
              ) : (
                rows.map((o) => {
                  const lines = byOrder[o.id] ?? [];
                  const qty = lines.reduce((s, l) => s + l.quantity, 0);
                  return (
                    <tr key={o.id} className="border-b border-base-300/70 align-top">
                      <td className="whitespace-nowrap px-4 py-2">
                        <span className="tabular text-front-100">{o.orderNo}</span>
                        {o.status === 'pending' && o.paymentStatus === 'unpaid' ? (
                          <CancelOrder id={o.id} orderNo={o.orderNo} />
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-front-300">
                        <span className="tabular">{(o.createdAtApi ?? '').slice(0, 10) || '—'}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-front-200">
                        {profileName(o.profileId, o.profileLabel)}
                      </td>
                      <td className="px-3 py-2">
                        <Status value={o.status} />
                      </td>
                      <td className="px-3 py-2">
                        <span className={`text-[11px] ${o.paymentStatus === 'paid' ? 'text-success' : 'text-warning'}`}>
                          {o.paymentStatus}
                        </span>
                      </td>
                      <td className="max-w-[180px] px-3 py-2 text-front-200">
                        <span className="line-clamp-2" title={o.recipientName ?? undefined}>
                          {o.recipientName ?? '—'}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="cursor-default whitespace-nowrap border-b border-dotted border-front-300/60 text-front-200">
                              {lines.length} / {qty} kit
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="bottom" className="max-w-[280px]">
                            <ul className="space-y-0.5">
                              {lines.map((l) => (
                                <li key={l.id}>
                                  {l.sku ?? l.name} × {l.quantity} — ${l.lineTotal.toFixed(2)}
                                </li>
                              ))}
                              {lines.length === 0 ? <li>No line items stored for this order.</li> : null}
                            </ul>
                          </TooltipContent>
                        </Tooltip>
                      </td>
                      <td className="tabular px-3 py-2 text-right text-front-100">${o.total.toFixed(2)}</td>
                      <td className="whitespace-nowrap px-4 py-2">
                        {o.trackingNo ? (
                          <span
                            className="tabular inline-flex max-w-[150px] items-center gap-1.5 text-primary-500"
                            title={o.trackingNo}
                          >
                            <IconTruck size={12} stroke={2} className="shrink-0" />
                            <span className="truncate">{o.trackingNo}</span>
                          </span>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-front-300">—</span>
                            </TooltipTrigger>
                            <TooltipContent side="left">Issued when the parcel is shipped</TooltipContent>
                          </Tooltip>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
