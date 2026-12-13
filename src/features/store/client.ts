/**
 * Typed client for the YTPEPS customer API (reverse-engineered, see docs/ytpeps-api.md).
 * No SDK, no chromium — plain fetch. Token is cached in SQLite (kv table) so a
 * restart does not re-login.
 */
import { db } from '@/lib/db';
import { kv } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { mapLimit } from '@/lib/async';
import { getSetting } from '@/features/settings/server/settings';
import { activeProfile, credentialsFor } from '@/features/store/server/profiles';

const TOKEN_KEY = 'ytpeps.token';
/** No store call may hang forever: it would block the order queue behind it. */
const REQUEST_TIMEOUT_MS = 20_000;

/**
 * The store occasionally answers 200 with an HTML error page (Cloudflare, a
 * maintenance splash). `JSON.parse` then throws "Unexpected token <" from deep
 * inside a sync, so turn it into a readable ApiError at the boundary.
 */
function parseJson(text: string, path: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(200, `Store sent something that is not JSON: ${text.slice(0, 160)}`, path);
  }
}

/** Store URL and API prefix are operator settings, editable at /settings. */
const baseUrl = () => (getSetting('ytpeps.baseUrl') || 'https://ytpeps.com').replace(/\/+$/, '');
const apiBase = () => (getSetting('ytpeps.apiBase') || '/api/v1/customer').replace(/\/+$/, '');

type YtpepsProduct = {
  id: number;
  categoryId: number;
  category: string;
  sku: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  coas: { name: string; fileUuid: string; lot: string; testDate: string }[];
  quantityPrices: { minQuantity: number; maxQuantity: number | null; unitPrice: number }[];
};

export type YtpepsAddress = {
  id: number;
  name: string;
  street: string;
  apt: string;
  city: string;
  region: string;
  postalCode: string;
  phone: string;
  isDefault: boolean;
};

type YtpepsCart = {
  items: {
    id: number;
    productId: number;
    product: { id: number; sku: string; name: string; category: string; stock: number; active: boolean };
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[];
  subtotal: number;
  shippingFee: number;
  total: number;
  shippingSaving: {
    thresholdAmount: number;
    additionalAmount: number;
    currentFee: number;
    nextFee: number;
    savingAmount: number;
  } | null;
};

type YtpepsParcel = {
  id: number;
  parcelUuid: string;
  parcelNo: number;
  status: string;
  trackingNo: string | null;
  carrier: string | null;
  packedAt: string | null;
  shippedAt: string | null;
  receivedAt: string | null;
  items: { productId: number; name: string; quantity: number; sku: string }[];
  shipments: { id: number; trackingNo: string | null; carrier: string | null; createdAt: string }[];
  events: {
    type: string;
    fromStatus: string | null;
    toStatus: string | null;
    note: string | null;
    occurredAt: string;
  }[];
};

export type YtpepsOrder = {
  id: number;
  orderNo: string;
  status: string;
  paymentStatus: string;
  buyerNote: string;
  subtotal: number;
  shippingFee: number;
  discountAmount: number;
  grossTotal: number;
  total: number;
  paidAmount: number;
  remainingAmount: number;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  recipientName: string;
  address?: YtpepsAddress;
  allowedActions: string[];
  fulfillmentSummary: Record<string, unknown>;
  items: {
    productId: number;
    sku: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    orderItemId: number;
    packedQuantity: number;
  }[];
  parcels?: YtpepsParcel[];
};

class ApiError extends Error {
  constructor(
    public status: number,
    public body: string,
    public path: string,
  ) {
    super(`YTPEPS ${status} on ${path}: ${body.slice(0, 300)}`);
  }
}

export class YtpepsClient {
  private token: string | null = null;
  private creds: { email: string; password: string } | null = null;

  /** Per-call credentials (a saved profile) take precedence over env. */
  useCredentials(email: string, password: string): void {
    this.creds = { email, password };
    this.token = null;
  }

  private rememberToken(token: string, expiresAt?: string) {
    this.token = token;
    const now = new Date().toISOString();
    db.insert(kv)
      .values({ key: TOKEN_KEY, value: JSON.stringify({ token, expiresAt: expiresAt ?? null }), updatedAt: now })
      .onConflictDoUpdate({
        target: kv.key,
        set: { value: JSON.stringify({ token, expiresAt: expiresAt ?? null }), updatedAt: now },
      })
      .run();
  }

  private cachedToken(): string | null {
    if (this.token) return this.token;
    const row = db.select().from(kv).where(eq(kv.key, TOKEN_KEY)).get();
    if (!row) return null;
    try {
      const { token, expiresAt } = JSON.parse(row.value) as { token: string; expiresAt: string | null };
      if (expiresAt && new Date(expiresAt).getTime() - 60_000 < Date.now()) return null;
      this.token = token;
      return token;
    } catch {
      return null;
    }
  }

  async login(): Promise<string> {
    const fallbackId = activeProfile()?.id ?? 0;
    const fallbackProfile = this.creds ? null : credentialsFor(fallbackId);
    const email = this.creds?.email ?? fallbackProfile?.email;
    const password = this.creds?.password ?? fallbackProfile?.password;
    if (!email || !password)
      throw new ApiError(
        0,
        'No store credentials: add a profile in Settings, then pick it when you order.',
        '/auth/login',
      );
    const res = await fetch(`${baseUrl()}${apiBase()}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) throw new ApiError(res.status, text, '/auth/login');
    const data = parseJson(text, '/auth/login') as { accessToken: string; expiresAt: string };
    this.rememberToken(data.accessToken, data.expiresAt);
    return data.accessToken;
  }

  private async authToken(): Promise<string> {
    return this.cachedToken() ?? (await this.login());
  }

  private async request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
    const token = await this.authToken();
    const headers = new Headers(init.headers);
    if (!headers.has('accept')) headers.set('accept', 'application/json');
    if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
    headers.set('authorization', `Bearer ${token}`);
    const res = await fetch(`${baseUrl()}${apiBase()}${path}`, {
      ...init,
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 401 && retry) {
      this.token = null;
      await this.login();
      return this.request<T>(path, init, false);
    }
    const text = await res.text();
    if (!res.ok) throw new ApiError(res.status, text, path);
    return (text ? parseJson(text, path) : null) as T;
  }

  me() {
    return this.request<{ customer: { id: number; name: string; email: string } }>(`/me`);
  }
  products() {
    return this.request<YtpepsProduct[]>(`/products`);
  }
  categories() {
    return this.request<{ id: number; name: string }[]>(`/categories`);
  }
  cart() {
    return this.request<YtpepsCart>(`/cart`);
  }

  setCartItem(productId: number, quantity: number) {
    return this.request<YtpepsCart>(`/cart/items/${productId}`, { method: 'PUT', body: JSON.stringify({ quantity }) });
  }
  removeCartItem(productId: number) {
    return this.request<null>(`/cart/items/${productId}`, { method: 'DELETE' });
  }
  clearCart() {
    return this.cart().then((c) => mapLimit(c.items, 6, (item) => this.removeCartItem(item.productId)));
  }

  addresses() {
    return this.request<YtpepsAddress[]>(`/addresses`);
  }
  createAddress(a: Omit<YtpepsAddress, 'id'>) {
    return this.request<{ id: number }>(`/addresses`, { method: 'POST', body: JSON.stringify(a) });
  }
  updateAddress(id: number, a: Omit<YtpepsAddress, 'id'>) {
    return this.request<null>(`/addresses/${id}`, { method: 'PUT', body: JSON.stringify(a) });
  }
  deleteAddress(id: number) {
    return this.request<null>(`/addresses/${id}`, { method: 'DELETE' });
  }

  /** step 1 of checkout: prices the cart against an address, returns a single-use token */
  quote(addressId: number, cartItems: { productId: number; quantity: number }[]) {
    return this.request<{
      quoteToken: string;
      total: number;
      subtotal: number;
      shippingFee: number;
      items: unknown[];
      address: YtpepsAddress;
    }>(`/order-quotes`, { method: 'POST', body: JSON.stringify({ addressId, cartItems }) });
  }

  /** step 2: the quote token is the authority — the server prices from it */
  placeOrder(quoteToken: string, buyerNote = '') {
    return this.request<YtpepsOrder>(`/orders`, { method: 'POST', body: JSON.stringify({ quoteToken, buyerNote }) });
  }

  orders(page = 1) {
    return this.request<{ items: YtpepsOrder[]; total: number }>(`/orders?page=${page}`);
  }
  order(id: number) {
    return this.request<YtpepsOrder>(`/orders/${id}`);
  }
  summary() {
    return this.request<Record<string, number>>(`/orders/summary`);
  }

  /** optimistic lock: expectedUpdatedAt must match what we last read */
  cancelOrder(id: number, reason = 'Cancelled from the order desk', expectedUpdatedAt: string) {
    return this.request<YtpepsOrder>(`/orders/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason, expectedUpdatedAt }),
    });
  }

  paymentChannels() {
    return this.request<
      {
        id: number;
        name: string;
        currencyCode: string;
        network: string;
        receivingAddress: string;
        qrFileUuid: string;
      }[]
    >(`/payment-channels`);
  }
}

let client: YtpepsClient | null = null;
export function getClient(): YtpepsClient {
  client ??= new YtpepsClient();
  return client;
}
export { ApiError };
