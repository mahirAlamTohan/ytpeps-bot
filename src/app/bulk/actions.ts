'use server';

import { db } from '@/lib/db';
import { products, profiles } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { getClient, ApiError } from '@/lib/ytpeps/client';
import { parseBulkOrder, resolveItems, suggestProducts } from '@/lib/parse-order.mjs';
import { credentialsFor, markUsed } from '@/lib/profiles';
import { recallOrder, rememberOrder, withOrderQueue } from '@/lib/order-queue';
import { createHash } from 'node:crypto';
import { logActivity } from '@/lib/activity';
import type { BulkLine, BulkState } from './state';

// A "use server" module may only export async functions — types and the initial
// state live in ./state.ts.

export async function submitBulkOrder(prev: BulkState, formData: FormData): Promise<BulkState> {
  try {
    return await withOrderQueue(() => runOrder(prev, formData));
  } catch (err) {
    // Anything that escapes the happy path (bad key, store down mid-flight,
    // a store payload we cannot parse) becomes a message next to the user's
    // paste — never a crashed page that throws the paste away.
    const message =
      err instanceof ApiError
        ? err.status
          ? `Store rejected it: ${err.status} ${err.body.slice(0, 200)}`
          : err.message
        : err instanceof Error
          ? err.message
          : 'Something went wrong.';
    logActivity({ kind: 'order_failed', level: 'danger', title: 'Order action failed', detail: message });
    return { status: 'error', message, warnings: [] };
  }
}

async function runOrder(_prev: BulkState, formData: FormData): Promise<BulkState> {
  const pasted = formData.get('paste');
  const text = typeof pasted === 'string' ? pasted : '';
  const parsed = parseBulkOrder(text);

  if (!parsed.ok) {
    return {
      status: 'error',
      message: 'That text is missing something — check the address fields and the order lines.',
      warnings: parsed.warnings,
      address: parsed.address,
    };
  }

  // Resolve identifiers against the local mirror first: it is the fastest failure
  // and the clearest error ("TSM10 is not a product") before anyone touches the store.
  const catalogue = db.select().from(products).all();
  const resolved = resolveItems(parsed.items, catalogue);
  const unknown = resolved.filter((i) => !i.product);
  if (unknown.length) {
    const detail = unknown
      .map((u) => {
        const near = suggestProducts(u.sku, catalogue);
        return near.length ? `${u.sku} (did you mean ${near.join(' / ')}?)` : u.sku;
      })
      .join(', ');
    return {
      status: 'error',
      message: `Not in the catalogue: ${detail}`,
      warnings: parsed.warnings,
      address: parsed.address,
    };
  }

  const lines: BulkLine[] = resolved.map((i) => {
    const p = i.product;
    if (!p) throw new Error(`Unresolved product ${i.sku}`);
    return {
      sku: p.sku,
      qty: i.qty,
      productId: p.id,
      name: p.name,
      unitPrice: p.price,
      lineTotal: Number((p.price * i.qty).toFixed(2)),
      stock: p.stock,
    };
  });

  // Demo mode — nothing leaves the machine. Flip DEMO_MODE=false once the store
  // credentials exist and you actually want live orders.
  const profileIdRaw = Number(formData.get('profileId') ?? 0);
  const profile = profileIdRaw ? db.select().from(profiles).where(eq(profiles.id, profileIdRaw)).get() : null;
  const profileLabel = profile?.label ?? 'no profile';

  if (process.env.DEMO_MODE !== 'false') {
    const subtotal = Number(lines.reduce((sum, l) => sum + l.lineTotal, 0).toFixed(2));
    const shipping = subtotal >= 600.01 ? 0 : 85;
    const demoNo = `DEMO-${Date.now().toString(36).toUpperCase()}`;
    logActivity({
      kind: 'order',
      level: 'info',
      title: `Demo quote ${demoNo}`,
      detail: `${parsed.address.name} — ${lines.length} line${lines.length === 1 ? '' : 's'}, $${(subtotal + shipping).toFixed(2)} as ${profileLabel}. Nothing sent to the store.`,
      meta: { demoNo, recipient: parsed.address.name, lines: lines.map((l) => `${l.sku} x${l.qty}`) },
    });
    return {
      status: 'quoted',
      demo: true,
      message: `Demo quote as ${profileLabel}. The store is not connected — no address, cart or order was created.`,
      warnings: parsed.warnings,
      address: parsed.address,
      lines,
      totals: { subtotal, shipping, total: Number((subtotal + shipping).toFixed(2)) },
      orderNo: demoNo,
      profileLabel,
    };
  }

  const creds = profile
    ? credentialsFor(profile.id)
    : process.env.YTPEPS_EMAIL && process.env.YTPEPS_PASSWORD
      ? { email: process.env.YTPEPS_EMAIL, password: process.env.YTPEPS_PASSWORD }
      : null;

  if (!creds) {
    return {
      status: 'error',
      message: 'No store login: add a profile in Settings, then pick it here.',
      warnings: parsed.warnings,
      address: parsed.address,
      lines,
    };
  }
  // What identifies "this order": the login, the ship-to and the lines.
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify({
        profile: profile?.id ?? 0,
        to: [parsed.address.name, parsed.address.street, parsed.address.city, parsed.address.postalCode],
        lines: lines.map((l) => `${l.sku}:${l.qty}`).sort((a, b) => a.localeCompare(b)),
      }),
    )
    .digest('hex')
    .slice(0, 16);

  const api = getClient();
  api.useCredentials(creds.email, creds.password);

  // A second submit of the same order (double click, retry, second tab) must not
  // buy it twice. Window is 15 minutes; the reply names the order that exists.
  if (process.env.ALLOW_ORDERS === 'true') {
    const already = recallOrder(fingerprint);
    if (already) {
      return {
        status: 'placed',
        message: `This exact order is already placed as ${already} — nothing new was created.`,
        warnings: parsed.warnings,
        address: parsed.address,
        lines,
        orderNo: already,
        profileLabel,
      };
    }
  }

  let createdAddressId: number | null = null;

  try {
    // Reuse an identical address if one exists; otherwise create it.
    const existing = await api.addresses();
    const match = existing.find(
      (a) =>
        a.name === parsed.address.name &&
        a.street === parsed.address.street &&
        a.city === parsed.address.city &&
        (a.postalCode ?? '') === parsed.address.postalCode,
    );

    let shipToId: number;
    if (match) {
      shipToId = match.id;
    } else {
      const created = await api.createAddress({
        name: parsed.address.name,
        street: parsed.address.street,
        apt: parsed.address.apt ?? '',
        city: parsed.address.city,
        region: parsed.address.region ?? '',
        postalCode: parsed.address.postalCode,
        phone: parsed.address.phone,
        isDefault: false,
      });
      shipToId = created.id;
      createdAddressId = created.id;
    }

    await api.clearCart();
    for (const line of lines) await api.setCartItem(line.productId, line.qty);

    const quote = await api.quote(
      shipToId,
      lines.map((l) => ({ productId: l.productId, quantity: l.qty })),
    );

    if (process.env.ALLOW_ORDERS !== 'true') {
      // Quote-only: leave nothing behind — not the address, not the cart.
      if (createdAddressId) await api.deleteAddress(createdAddressId).catch(() => undefined);
      await api.clearCart().catch(() => undefined);
      logActivity({
        kind: 'order',
        level: 'warning',
        title: 'Order quoted, not placed',
        detail: `${parsed.address.name} — $${quote.total.toFixed(2)} as ${profileLabel}. ALLOW_ORDERS is off.`,
        meta: { recipient: parsed.address.name, totals: quote },
      });
      return {
        status: 'quoted',
        message: `Quoted against the live store (ordering is off — set ALLOW_ORDERS=true to place it).`,
        warnings: parsed.warnings,
        address: parsed.address,
        lines,
        totals: { subtotal: quote.subtotal, shipping: quote.shippingFee, total: quote.total },
      };
    }

    const order = await api.placeOrder(quote.quoteToken, 'Bulk order from the hub');
    rememberOrder(fingerprint, order.orderNo);
    if (profile) markUsed(profile.id);
    logActivity({
      kind: 'order',
      level: 'success',
      title: `Order ${order.orderNo} placed`,
      detail: `${parsed.address.name} — ${lines.length} line${lines.length === 1 ? '' : 's'}, $${order.total.toFixed(2)} as ${profileLabel}. Payment is due on ytpeps.com.`,
      meta: {
        orderNo: order.orderNo,
        recipient: parsed.address.name,
        subtotal: order.subtotal,
        shipping: order.shippingFee,
        total: order.total,
        lines: lines.map((l) => `${l.sku} x${l.qty}`),
      },
    });
    return {
      status: 'placed',
      message: `Order ${order.orderNo} placed as ${profileLabel} — payment is still due on ytpeps.com.`,
      warnings: parsed.warnings,
      address: parsed.address,
      lines,
      totals: { subtotal: order.subtotal, shipping: order.shippingFee, total: order.total },
      orderNo: order.orderNo,
      profileLabel,
    };
  } catch (err) {
    if (createdAddressId) await api.deleteAddress(createdAddressId).catch(() => undefined);
    const message =
      err instanceof ApiError
        ? err.status === 429
          ? 'The store is rate-limiting requests (429). Nothing was placed — wait a minute and submit again.'
          : err.status >= 500
            ? `The store is not answering properly (${err.status}). Nothing was placed — try again shortly.`
            : `Store rejected it: ${err.status} ${err.body.slice(0, 160)}`
        : (err as Error).message;
    logActivity({
      kind: 'order_failed',
      level: 'danger',
      title: 'Order failed',
      detail: message,
      meta: { recipient: parsed.address.name, lines: lines.map((l) => `${l.sku} x${l.qty}`) },
    });
    return { status: 'error', message, warnings: parsed.warnings, address: parsed.address, lines };
  }
}
