/** Shapes shared by the parser, the order form and the server action. */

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

export const EMPTY_ADDRESS: ParsedAddress = {
  name: '',
  street: '',
  apt: '',
  city: '',
  region: '',
  postalCode: '',
  phone: '',
  country: '',
};

export type ParsedItem = { sku: string; qty: number; raw: string };

export type CatalogueProduct = { id: number; sku: string; name: string; price: number; stock: number };

export type ResolvedItem<T extends CatalogueProduct = CatalogueProduct> = ParsedItem & {
  product: T | null;
  lineTotal: number;
};

/** Where the address block ended and the order block began. */
export type BlockSource = 'order-keyword' | 'first-non-key-line' | 'none';

export type ParsedBulkOrder = {
  address: ParsedAddress;
  items: ParsedItem[];
  warnings: string[];
  unknownKeys: string[];
  separator: BlockSource;
  ok: boolean;
};
