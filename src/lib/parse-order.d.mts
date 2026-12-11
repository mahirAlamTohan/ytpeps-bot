export type ParsedAddress = {
  name: string;
  street: string;
  apt: string;
  city: string;
  region: string;
  postalCode: string;
  phone: string;
  country: string;
};

export type ParsedItem = { sku: string; qty: number; raw: string };

export type CatalogueProduct = { id: number; sku: string; name: string; price: number; stock: number };

export type ResolvedItem = ParsedItem & { product: CatalogueProduct | null; lineTotal: number };

export type ParsedBulkOrder = {
  address: ParsedAddress;
  items: ParsedItem[];
  warnings: string[];
  unknownKeys: string[];
  separator: string;
  ok: boolean;
};


export function normaliseText(input: string): string;
export function parseOrderLine(line: string): ParsedItem | null;
export function findProduct(identifier: string, catalogue: CatalogueProduct[]): CatalogueProduct | null;
export function parseBulkOrder(text: string): ParsedBulkOrder;
export function suggestProducts(identifier: string, catalogue: CatalogueProduct[], limit?: number): string[];
export function resolveItems<T extends CatalogueProduct>(items: ParsedItem[], catalogue: T[]): (ParsedItem & { product: T | null; lineTotal: number })[];
