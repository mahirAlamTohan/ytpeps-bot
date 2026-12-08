import type { ParsedAddress } from '@/lib/parse-order.mjs';

export type BulkLine = {
  sku: string;
  qty: number;
  productId: number;
  name: string;
  unitPrice: number;
  lineTotal: number;
  stock: number;
};

export type BulkState = {
  status: 'idle' | 'quoted' | 'placed' | 'error';
  message: string;
  warnings: string[];
  address?: ParsedAddress;
  lines?: BulkLine[];
  totals?: { subtotal: number; shipping: number; total: number };
  orderNo?: string;
  /** true when nothing left the machine (no store connection) */
  demo?: boolean;
  /** which saved store login was used */
  profileLabel?: string;
};

export const initialState: BulkState = { status: 'idle', message: '', warnings: [] };
