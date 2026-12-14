/**
 * Tracking extraction — pure functions, no DB, no imports.
 *
 * What the live API actually does (verified 2026-12-08):
 *   pending / unpaid   -> parcels: []
 *   packed             -> parcels[0].status "packed",   trackingNo: null
 *   shipped            -> parcels[0].status "shipped",  trackingNo: "386099608338", shippedAt set
 *   received           -> receivedAt set
 * So a tracking number only exists once a parcel has been shipped, and the
 * number lives on the parcel (and again on parcel.shipments[]).
 */

type TrackingParcelEvent = { type?: string | null; occurredAt?: string | null };
type TrackingParcel = {
  trackingNo?: string | null;
  carrier?: string | null;
  status?: string | null;
  packedAt?: string | null;
  shippedAt?: string | null;
  events?: TrackingParcelEvent[] | null;
  shipments?: { trackingNo?: string | null }[] | null;
};
export type TrackingSource = { parcels?: TrackingParcel[] | null } | null | undefined;

export type TrackingSummary = {
  trackingNo: string | null;
  carrier: string | null;
  packedAt: string | null;
  shippedAt: string | null;
  parcelStatus: string | null;
  parcels: number;
};

function firstEventTime(parcels: TrackingParcel[], type: string): string | null {
  for (const p of parcels) {
    for (const e of p.events ?? []) if (e.type === type && e.occurredAt) return e.occurredAt;
  }
  return null;
}

/** Pull the parcel/tracking state out of a full order detail payload. */
export function extractTracking(order: TrackingSource): TrackingSummary {
  const parcels = Array.isArray(order?.parcels) ? order.parcels : [];
  const shipped = parcels.filter((p) => Boolean(p.trackingNo) || p.status === 'shipped' || Boolean(p.shippedAt));
  const pick = shipped.find((p) => p.trackingNo) ?? shipped[0] ?? parcels[0] ?? null;

  const allTracking = parcels
    .flatMap((p) => [p.trackingNo, ...(Array.isArray(p.shipments) ? p.shipments.map((s) => s.trackingNo) : [])])
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

  const packedAt = parcels.map((p) => p.packedAt).filter(Boolean).sort()[0] ?? firstEventTime(parcels, 'parcel_packed');
  const shippedAt =
    parcels.map((p) => p.shippedAt).filter(Boolean).sort()[0] ?? firstEventTime(parcels, 'parcel_shipped');

  return {
    trackingNo: allTracking[0] ?? null,
    carrier: pick?.carrier ?? null,
    packedAt: packedAt ?? null,
    shippedAt: shippedAt ?? null,
    parcelStatus: pick?.status ?? null,
    parcels: parcels.length,
  };
}
