'use server';

import { db } from '@/lib/db';
import { products } from '@/lib/db/schema';
import { getClient } from '@/features/store/client';
import { describeStoreError } from '@/features/store/errors';
import { mapLimit } from '@/lib/async';
import { parseBulkOrder, resolveItems, suggestProducts } from '@/features/orders/lib/parser';
import { activeProfile, credentialsFor, markUsed } from '@/features/store/server/profiles';
import { recallOrder, rememberOrder, withOrderQueue } from '@/features/orders/server/queue';
import { saveAddressFromStore, savePlacedOrder } from '@/features/orders/server/repository';
import { createHash } from 'node:crypto';
import { logActivity } from '@/features/activity/server/activity';
import { notify } from '@/features/notifications/server/notifications';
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
    const message = describeStoreError(err);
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
  const allProducts = db.select().from(products).all();
  const catalogue = allProducts.filter((p) => p.available === 1);
  const resolved = resolveItems(parsed.items, catalogue);
  const unknown = resolved.filter((i) => !i.product);
  if (unknown.length) {
    // A product the store stopped selling is a different sentence from a typo.
    const delisted = allProducts.filter((p) => p.available === 0);
    const retired = unknown.filter((u) => delisted.some((p) => p.sku.toLowerCase() === u.sku.toLowerCase()));
    const typos = unknown.filter((u) => !retired.some((r) => r === u));
    const parts: string[] = [];
    if (retired.length) {
      parts.push(
        `${retired.map((r) => r.sku).join(', ')} ${retired.length === 1 ? 'is' : 'are'} no longer sold by the store — take ${retired.length === 1 ? 'it' : 'them'} out of the paste`,
      );
    }
    if (typos.length) {
      const detail = typos
        .map((u) => {
          const near = suggestProducts(u.sku, catalogue);
          return near.length ? `${u.sku} (did you mean ${near.join(' / ')}?)` : u.sku;
        })
        .join(', ');
      parts.push(`not in the catalogue: ${detail}`);
    }
    return {
      status: 'error',
      message: parts.join('; ').replace(/^./, (c) => c.toUpperCase()),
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

  const profile = activeProfile();
  const profileLabel = profile?.label ?? 'no account';

  if (!profile) {
    return {
      status: 'error',
      message: 'No store login: connect the store account in Settings before placing an order.',
      warnings: parsed.warnings,
      address: parsed.address,
      lines,
    };
  }

  // The store would reject these anyway; say so before touching it.
  const shortfall = lines.filter((l) => l.stock <= 0 || l.qty > l.stock);
  if (shortfall.length) {
    const detail = shortfall
      .map((l) => (l.stock <= 0 ? `${l.sku} is out of stock` : `${l.sku}: only ${l.stock} in stock`))
      .join('; ');
    return {
      status: 'error',
      message: `${detail} — remove the line or lower the quantity.`,
      warnings: parsed.warnings,
      address: parsed.address,
      lines,
    };
  }

  const creds = credentialsFor(profile.id);
  if (!creds) {
    return {
      status: 'error',
      message: 'The connected store account has no usable login — reconnect it in Settings.',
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
    await mapLimit(lines, 6, (line) => api.setCartItem(line.productId, line.qty));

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

    const order = await api.placeOrder(quote.quoteToken, '');
    rememberOrder(fingerprint, order.orderNo);
    // Local-first: the order exists here before the next sync would find it, and
    // these rows are the only record of who placed it.
    savePlacedOrder({ order, profileId: profile.id, profileLabel, lines });
    saveAddressFromStore(quote.address);
    markUsed(profile.id);
    notify({
      kind: 'order',
      title: `Order ${order.orderNo} placed`,
      detail: `${parsed.address.name} — ${lines.length} line${lines.length === 1 ? '' : 's'}, $${order.total.toFixed(2)} as ${profileLabel}`,
      href: '/orders',
      orderNo: order.orderNo,
    });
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
    // Leave the store exactly as we found it: no orphan address, no half-filled cart.
    if (createdAddressId) await api.deleteAddress(createdAddressId).catch(() => undefined);
    await api.clearCart().catch(() => undefined);
    const message = describeStoreError(err, new Map(lines.map((l) => [l.productId, l.sku])));
    notify({
      kind: 'order',
      level: 'danger',
      title: `Order failed for ${parsed.address.name}`,
      detail: message,
      href: '/orders/new',
    });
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
