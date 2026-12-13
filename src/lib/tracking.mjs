/**
 * Tracking extraction — pure functions, no DB, no imports.
 * Shared by the app (TypeScript) and the verification script (plain node).
 *
 * What the live API actually does (verified 2026-12-08):
 *   pending / unpaid   -> parcels: []
 *   packed             -> parcels[0].status "packed",   trackingNo: null
 *   shipped            -> parcels[0].status "shipped",  trackingNo: "386099608338", shippedAt set
 *   received           -> receivedAt set
 * So a tracking number only exists once a parcel has been shipped, and the
 * number lives on the parcel (and again on parcel.shipments[]).
 */

/**
 * @param {any} order  full order detail from GET /orders/{id}
 * @returns {{trackingNo: string|null, carrier: string|null, packedAt: string|null,
 *            shippedAt: string|null, parcelStatus: string|null, parcels: number}}
 */
export function extractTracking(order) {
  const parcels = Array.isArray(order?.parcels) ? order.parcels : [];
  const shipped = parcels.filter((p) => p && (p.trackingNo || p.status === 'shipped' || p.shippedAt));
  const pick = shipped.find((p) => p.trackingNo) || shipped[0] || parcels[0] || null;

  const allTracking = parcels
    .flatMap((p) => [p?.trackingNo, ...(Array.isArray(p?.shipments) ? p.shipments.map((s) => s?.trackingNo) : [])])
    .filter((v) => typeof v === 'string' && v.trim().length > 0);

  const packedAt =
    parcels
      .map((p) => p?.packedAt)
      .filter(Boolean)
      .sort()[0] ?? firstEventTime(parcels, 'parcel_packed');
  const shippedAt =
    parcels
      .map((p) => p?.shippedAt)
      .filter(Boolean)
      .sort()[0] ?? firstEventTime(parcels, 'parcel_shipped');

  return {
    trackingNo: allTracking[0] ?? null,
    carrier: pick?.carrier ?? null,
    packedAt: packedAt ?? null,
    shippedAt: shippedAt ?? null,
    parcelStatus: pick?.status ?? null,
    parcels: parcels.length,
  };
}

function firstEventTime(parcels, type) {
  for (const p of parcels) {
    for (const e of p?.events ?? []) if (e?.type === type && e?.occurredAt) return e.occurredAt;
  }
  return null;
}

/** Human status for the dashboard and the alerts. */
export function describeOrder(order) {
  const t = extractTracking(order);
  if (order.status === 'cancelled') return 'cancelled';
  if (order.paymentStatus === 'unpaid') return 'awaiting payment';
  if (order.status === 'received') return 'delivered';
  if (t.trackingNo) return `in transit · ${t.trackingNo}`;
  if (order.status === 'packed') return 'preparing to ship (no tracking yet)';
  return order.status;
}

/** "KLOW80 (GHK-Cu…" vs "klow80" — normalise for name/sku lookup. */
export function normalizeSku(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-') // hyphen variants incl. non-breaking
    .replace(/\s+/g, '')
    .trim();
}
