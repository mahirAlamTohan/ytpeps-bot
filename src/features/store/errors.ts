import { ApiError } from '@/features/store/client';

/**
 * Turns a failed store call into a sentence a seller can act on. The store's
 * own messages are terse and machine-shaped (`{"code":"INSUFFICIENT_STOCK",…}`),
 * so codes are mapped here and the raw body is only a last resort.
 */
export function describeStoreError(err: unknown, skuByProductId?: Map<number, string>): string {
  if (!(err instanceof ApiError)) {
    const text = (err as Error)?.message ?? 'Something went wrong talking to the store.';
    if (/timed out|timeout|aborted/i.test(text)) {
      return 'The store stopped answering. Nothing was placed — check the desk in a minute before retrying.';
    }
    return text;
  }

  let code = '';
  let said = '';
  try {
    const body = JSON.parse(err.body) as { code?: string; message?: string };
    code = body?.code ?? '';
    said = body?.message ?? '';
  } catch {
    said = err.body.slice(0, 140);
  }

  const productId = Number(/\/cart\/items\/(\d+)/.exec(err.path)?.[1] ?? 0);
  const sku = productId ? skuByProductId?.get(productId) : undefined;
  const which = sku ? ` (${sku})` : '';

  switch (code) {
    case 'INSUFFICIENT_STOCK':
      return `Not enough stock${which} — one line asks for more than the store has. Lower the quantity and try again.`;
    case 'PRODUCT_NOT_AVAILABLE':
      return `${sku ?? 'A product'} is listed but not currently sold by the store — remove it and try again.`;
    case 'INVALID_ADDRESS':
      return 'The store rejected the address: postal code or phone format is invalid. Check both and try again.';
    case 'INVALID_QUANTITY':
      return `The store rejected the quantity${which} — it must be a whole number above zero.`;
    case 'QUOTE_EXPIRED':
      return 'The price quote expired before checkout. Submit again — nothing was placed.';
    case 'OUT_OF_STOCK':
      return `A product in this order is out of stock${which}.`;
  }

  if (err.status === 401 || err.status === 403) {
    return 'The store refused the login. Check the email and password in Settings → Store account (disconnect, then connect again).';
  }
  if (err.status === 404) {
    return 'The store answered "not found" — the API path in Settings may be wrong.';
  }
  if (err.status === 429) {
    return 'The store is rate-limiting requests. Nothing was placed — wait a minute and submit again.';
  }
  if (err.status >= 500) {
    return `The store is not answering properly (${err.status}). Nothing was placed — try again shortly.`;
  }
  if (said) return `The store said: ${said}`;
  return `The store rejected the request (${err.status}).`;
}
