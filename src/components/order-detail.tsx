'use client';

import { useEffect, useState } from 'react';
import { IconX, IconCopy, IconCheck, IconTruck, IconMapPin, IconPackage } from '@tabler/icons-react';
import { loadOrderDetail } from '@/app/actions';
import { money } from '@/lib/format';
import { Spinner } from '@/components/spinner';

/** Shapes returned by loadOrderDetail — kept local so the client never imports the DB schema. */
type Detail = {
  order: {
    id: number;
    orderNo: string;
    status: string;
    paymentStatus: string;
    subtotal: number;
    shippingFee: number;
    total: number;
    paidAmount: number;
    recipientName: string | null;
    buyerNote: string | null;
    createdAtApi: string | null;
    updatedAtApi: string | null;
    cancelledAt: string | null;
    packedAt: string | null;
    shippedAt: string | null;
    trackingNo: string | null;
    carrier: string | null;
    profileLabel: string | null;
    profileId: number | null;
  };
  items: { id: number; sku: string | null; name: string; quantity: number; unitPrice: number; lineTotal: number }[];
  parcels: { id: number; parcelNo: number | null; status: string; trackingNo: string | null; carrier: string | null }[];
  events: { id: number; type: string; fromStatus: string | null; toStatus: string | null; note: string | null; occurredAt: string | null }[];
  address: {
    name: string;
    street: string;
    apt: string | null;
    city: string;
    region: string | null;
    postalCode: string | null;
    phone: string | null;
  } | null;
};

const STATUS_TONE: Record<string, string> = {
  pending: 'border-warning/40 bg-warning-bg text-warning',
  packed: 'border-info/40 bg-info-bg text-info',
  shipped: 'border-success/40 bg-success-bg text-success',
  received: 'border-success/40 bg-success-bg text-success',
  cancelled: 'border-danger/40 bg-danger-bg text-danger',
};

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="micro">{label}</dt>
      <dd className="mt-1 text-[12px] text-front-100">{value}</dd>
    </div>
  );
}

export function OrderDetailDialog({ orderId, onClose }: { orderId: number | null; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (orderId === null) return;
    let alive = true;
    setDetail(null);
    setError(null);
    loadOrderDetail(orderId)
      .then((d) => {
        if (alive) setDetail(d);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : 'Could not load the order.');
      });
    return () => {
      alive = false;
    };
  }, [orderId]);

  useEffect(() => {
    if (orderId === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [orderId, onClose]);

  if (orderId === null) return null;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      setError('Clipboard is blocked by the browser.');
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto px-4 py-[6vh]">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close order details"
        onClick={onClose}
        className="fixed inset-0 cursor-default bg-black/55 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Order details"
        className="relative w-full max-w-[760px] animate-[pop-in_140ms_ease-out] overflow-hidden rounded-xl border border-base-300 bg-base-100 shadow-2xl shadow-black/40"
      >
        <header className="flex items-center gap-3 border-b border-base-300 bg-base-200 px-4 py-3">
          <IconPackage size={16} className="text-front-300" />
          <div className="min-w-0">
            <p className="tabular truncate text-[14px] font-medium text-front-100">
              {detail?.order.orderNo ?? (error ? 'Order' : 'Loading…')}
            </p>
            {detail?.order.recipientName ? (
              <p className="truncate text-[11px] text-front-300">{detail.order.recipientName}</p>
            ) : null}
          </div>
          {detail ? (
            <span
              className={`ml-2 rounded-md border px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] ${
                STATUS_TONE[detail.order.status] ?? 'border-base-300 text-front-200'
              }`}
            >
              {detail.order.status}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ml-auto grid size-7 place-items-center rounded-md border border-base-300 text-front-300 transition-colors hover:text-front-100"
          >
            <IconX size={14} />
          </button>
        </header>

        <div className="px-4 py-3">
          {error ? (
            <p className="py-6 text-center text-[12px] text-danger">{error}</p>
          ) : !detail ? (
            <div className="grid place-items-center py-10">
              <Spinner size={16} />
            </div>
          ) : (
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Field label="Placed" value={(detail.order.createdAtApi ?? '—').slice(0, 10)} />
                <Field label="Payment" value={detail.order.paymentStatus} />
                <Field label="Total" value={money(detail.order.total)} />
                <Field
                  label="Profile"
                  value={detail.order.profileLabel ?? (detail.order.profileId ? `#${detail.order.profileId}` : '—')}
                />
              </dl>

              <div className="grid gap-3 sm:grid-cols-2">
                <section className="rounded-lg border border-base-300 bg-base-200/60 p-3">
                  <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.09em] text-front-300">
                    <IconMapPin size={13} /> Ship to
                  </p>
                  {detail.address ? (
                    <address className="mt-2 space-y-0.5 text-[12px] not-italic leading-5 text-front-100">
                      <p>{detail.address.name}</p>
                      <p className="text-front-200">
                        {detail.address.street}
                        {detail.address.apt ? `, ${detail.address.apt}` : ''}
                      </p>
                      <p className="text-front-200">
                        {detail.address.city}
                        {detail.address.region ? `, ${detail.address.region}` : ''} {detail.address.postalCode ?? ''}
                      </p>
                      {detail.address.phone ? <p className="tabular text-front-300">{detail.address.phone}</p> : null}
                    </address>
                  ) : (
                    <p className="mt-2 text-[12px] text-front-300">
                      Address not mirrored yet — run a sync, or the address was deleted at the store.
                    </p>
                  )}
                </section>

                <section className="rounded-lg border border-base-300 bg-base-200/60 p-3">
                  <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.09em] text-front-300">
                    <IconTruck size={13} /> Tracking
                  </p>
                  {detail.order.trackingNo ? (
                    <div className="mt-2 flex items-center gap-2">
                      <code className="tabular flex-1 break-all rounded-sm border border-base-300 bg-base-100 px-2 py-1 text-[12px] text-front-100">
                        {detail.order.trackingNo}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void copy(detail.order.trackingNo ?? '');
                        }}
                        className="grid size-7 shrink-0 place-items-center rounded-md border border-base-300 text-front-300 hover:text-front-100"
                        aria-label="Copy tracking number"
                      >
                        {copied ? <IconCheck size={13} className="text-success" /> : <IconCopy size={13} />}
                      </button>
                    </div>
                  ) : (
                    <p className="mt-2 text-[12px] text-front-300">No tracking yet — it arrives when the parcel ships.</p>
                  )}
                  {detail.order.carrier ? (
                    <p className="mt-1 text-[11px] text-front-300">{detail.order.carrier}</p>
                  ) : null}
                </section>
              </div>

              <section>
                <p className="mb-1.5 text-[11px] uppercase tracking-[0.09em] text-front-300">
                  Lines ({detail.items.length})
                </p>
                <div className="overflow-hidden rounded-lg border border-base-300">
                  <table className="w-full text-left text-[12px]">
                    <thead className="bg-base-200 text-front-300">
                      <tr>
                        <th className="px-3 py-1.5 font-normal">SKU</th>
                        <th className="px-3 py-1.5 font-normal">Item</th>
                        <th className="px-3 py-1.5 text-right font-normal">Qty</th>
                        <th className="px-3 py-1.5 text-right font-normal">Unit</th>
                        <th className="px-3 py-1.5 text-right font-normal">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.items.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-4 text-center text-front-300">
                            No line items stored for this order.
                          </td>
                        </tr>
                      ) : (
                        detail.items.map((l) => (
                          <tr key={l.id} className="border-t border-base-300/60">
                            <td className="tabular px-3 py-1.5 text-primary-500">{l.sku ?? '—'}</td>
                            <td className="px-3 py-1.5 text-front-100">{l.name}</td>
                            <td className="tabular px-3 py-1.5 text-right text-front-200">{l.quantity}</td>
                            <td className="tabular px-3 py-1.5 text-right text-front-300">{money(l.unitPrice)}</td>
                            <td className="tabular px-3 py-1.5 text-right text-front-100">{money(l.lineTotal)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot className="border-t border-base-300 bg-base-200/60">
                      <tr>
                        <td colSpan={4} className="px-3 py-1 text-right text-[11px] text-front-300">
                          Subtotal · freight
                        </td>
                        <td className="tabular px-3 py-1 text-right text-[12px] text-front-100">
                          {money(detail.order.subtotal)} · {money(detail.order.shippingFee)}
                        </td>
                      </tr>
                      <tr>
                        <td colSpan={4} className="px-3 py-1 text-right text-[11px] text-front-300">
                          Total
                        </td>
                        <td className="tabular px-3 py-1 text-right text-[13px] font-medium text-front-100">
                          {money(detail.order.total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>

              {detail.parcels.length > 0 || detail.events.length > 0 ? (
                <section>
                  <p className="mb-1.5 text-[11px] uppercase tracking-[0.09em] text-front-300">Parcels &amp; events</p>
                  <ul className="space-y-1.5">
                    {detail.parcels.map((p) => (
                      <li key={p.id} className="rounded-md border border-base-300 px-3 py-1.5 text-[12px]">
                        <span className="text-front-100">Parcel {p.parcelNo ?? p.id}</span>
                        <span className="ml-2 text-front-300">{p.status}</span>
                        {p.trackingNo ? <span className="tabular ml-2 text-primary-500">{p.trackingNo}</span> : null}
                      </li>
                    ))}
                    {detail.events.map((e) => (
                      <li key={e.id} className="flex items-baseline gap-2 px-1 text-[11px]">
                        <span className="tabular text-front-300">{(e.occurredAt ?? '').slice(0, 16).replace('T', ' ')}</span>
                        <span className="text-front-200">
                          {e.type.replaceAll('_', ' ')}
                          {e.toStatus ? ` → ${e.toStatus}` : ''}
                        </span>
                        {e.note ? <span className="text-front-300">· {e.note}</span> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {detail.order.buyerNote ? (
                <p className="rounded-md border border-base-300 bg-base-200/60 px-3 py-2 text-[12px] text-front-200">
                  <span className="micro mr-2">Note</span>
                  {detail.order.buyerNote}
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
