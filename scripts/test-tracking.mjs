/**
 * Verification: does the tracking extractor read the real API shapes correctly?
 *
 *   node scripts/test-tracking.mjs
 *
 * Fixtures are two live responses captured 2026-12-08:
 *   shipped order YT12029473 -> parcel shipped, trackingNo "386099608338"
 *   packed  order YT12077613 -> parcel packed,  trackingNo null
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { extractTracking, describeOrder, normalizeSku } from '../src/lib/tracking.mjs';

const raw = JSON.parse(fs.readFileSync('docs/captures/ytpeps_order_shapes.json', 'utf8'));
let passed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed++;
    console.log(`  ok   ${name}`);
  } catch (err) {
    console.error(`  FAIL ${name}\n       ${err.message}`);
    process.exitCode = 1;
  }
};

const shipped = raw.shipped;
const packed = raw.packed;

check('shipped order exposes its tracking number', () => {
  const t = extractTracking(shipped);
  assert.equal(t.trackingNo, '386099608338');
  assert.equal(t.shippedAt, '2026-12-04T11:09:58.274294Z');
  assert.equal(t.parcelStatus, 'shipped');
});

check('packed order has no tracking yet', () => {
  const t = extractTracking(packed);
  assert.equal(t.trackingNo, null);
  assert.equal(t.parcelStatus, 'packed');
  assert.ok(t.packedAt, 'packedAt should be set');
  assert.ok(!t.shippedAt, 'shippedAt should still be null');
});

check('describeOrder reads like a human status', () => {
  assert.match(describeOrder(shipped), /in transit · 386099608338/);
  assert.match(describeOrder(packed), /preparing to ship/);
  assert.equal(describeOrder({ status: 'cancelled', paymentStatus: 'unpaid' }), 'cancelled');
  assert.equal(describeOrder({ status: 'pending', paymentStatus: 'unpaid', parcels: [] }), 'awaiting payment');
});

check('empty parcel list is safe', () => {
  const t = extractTracking({ parcels: [] });
  assert.equal(t.trackingNo, null);
  assert.equal(t.parcels, 0);
});

check('tracking falls back to parcel.shipments[]', () => {
  const t = extractTracking({
    parcels: [{ id: 1, status: 'shipped', trackingNo: null, shipments: [{ trackingNo: 'ZZ999' }] }],
  });
  assert.equal(t.trackingNo, 'ZZ999');
});

check('sku normalisation survives hyphen variants', () => {
  assert.equal(normalizeSku('PE22\u201128'), normalizeSku('pe22-28'));
  assert.equal(normalizeSku(' ts m10 '), 'TSM10');
});

console.log(`\n${passed} check(s) passed`);
