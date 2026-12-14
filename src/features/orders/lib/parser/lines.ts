import { QTY_SUFFIX_PATTERN, SEPARATOR_PATTERN, UNIT_WORDS } from './config';
import type { CatalogueProduct, ParsedItem, ResolvedItem } from './types';

const strip = (token: string): string => token.replace(/^[^\w]+|[^\w]+$/g, '');

/** `TSM10` / `tsm 10` / `BPC-157` → comparison key (`TSM10`, `BPC157`). */
function skuKey(value: string | null | undefined): string {
  return (value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** `Retatrutide 30mg` → `retatrutide 30mg` for name comparisons. */
function nameKey(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * `<identifier> <qty>` where the identifier is a SKU or a product name and the
 * quantity is either the last or the first number on the line.
 *
 *   TSM10 x 2 KIT   TSM10 2   tc10 - 9   MT2 --- 5   BPC-157 10
 *   Retatrutide 30mg x 2   2 x TSM10   TSM10, 4 pcs
 *
 * Strict on purpose: no quantity, no letters in the identifier, or a quantity
 * outside 1–9999 is refused rather than guessed.
 */
function parseOrderLine(line: string): ParsedItem | null {
  const raw = line.trim();
  if (!raw) return null;

  const cleaned = raw
    .replace(/[×✕✖⨯]/g, ' x ')
    .replace(/[\u2013\u2014\u2212]/g, ' - ')
    .replace(/[()[\]]/g, ' ')
    .replace(/^\s*(?:[-•·*+]\s*|\d{1,2}[.)]\s+)/, '')
    .trim();

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;

  // trailing unit words: "10 kit" / "10 kits"
  while (tokens.length > 1 && UNIT_WORDS.has(strip(tokens.at(-1) ?? '').toLowerCase())) tokens.pop();
  if (tokens.length < 2) return null;

  const lastQty = strip(tokens.at(-1) ?? '').replace(QTY_SUFFIX_PATTERN, '');
  const firstQty = strip(tokens[0] ?? '').replace(QTY_SUFFIX_PATTERN, '');

  let qty: number;
  let idTokens: string[];
  if (/^\d{1,5}$/.test(lastQty)) {
    qty = Number(lastQty);
    idTokens = tokens.slice(0, -1);
  } else if (/^\d{1,5}$/.test(firstQty)) {
    qty = Number(firstQty);
    idTokens = tokens.slice(1);
  } else {
    return null;
  }

  while (idTokens.length && SEPARATOR_PATTERN.test(idTokens[0] ?? '')) idTokens.shift();
  while (idTokens.length && SEPARATOR_PATTERN.test(idTokens.at(-1) ?? '')) idTokens.pop();

  const id = idTokens.join(' ').replace(/\s+/g, ' ').trim();
  if (!id) return null;
  // A pasted blob is not a product name: cap the identifier so one hostile line
  // cannot carry kilobytes into the DB, an alert, or the store request.
  if (id.length > 80) return null;
  if (!/[A-Za-z]/.test(id)) return null;
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._+&/-]*$/.test(id)) return null;
  if (!Number.isInteger(qty) || qty < 1 || qty > 9999) return null;

  // a single token that carries a digit is a SKU and gets normalised
  const looksLikeSku = !/\s/.test(id) && /\d/.test(id);
  return { sku: looksLikeSku ? id.toUpperCase() : id, qty, raw: raw.slice(0, 200) };
}

/** Every line → items, with commas and semicolons treated as separators too. */
export function parseOrderLines(lines: string[]): { items: ParsedItem[]; rejected: string[] } {
  const chunks = lines
    .flatMap((line) => line.split(/[,;]+/))
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  const rejected: string[] = [];
  const merged = new Map<string, ParsedItem>();

  for (const chunk of chunks) {
    const parsed = parseOrderLine(chunk);
    if (!parsed) {
      rejected.push(chunk);
      continue;
    }
    // Same product written as "RT30" and "rt-30" must land on one cart line.
    const key = skuKey(parsed.sku) || parsed.sku.toLowerCase();
    const existing = merged.get(key);
    if (existing) existing.qty += parsed.qty;
    else merged.set(key, { ...parsed });
  }

  const items: ParsedItem[] = [];
  for (const item of merged.values()) {
    if (item.qty > 0) items.push(item);
    else rejected.push(item.raw);
  }
  return { items, rejected };
}

/**
 * Resolve a pasted identifier against the catalogue: exact SKU, then exact
 * name, then a unique partial name. Ambiguity resolves to null so the UI can
 * ask instead of guessing.
 */
function findProduct<T extends CatalogueProduct>(identifier: string, catalogue: T[]): T | null {
  const key = skuKey(identifier);
  if (!key) return null;
  const bySku = catalogue.find((p) => skuKey(p.sku) === key);
  if (bySku) return bySku;

  const name = nameKey(identifier);
  if (!name) return null;
  const exactName = catalogue.filter((p) => nameKey(p.name) === name);
  if (exactName.length === 1) return exactName[0];
  if (name.length < 3) return null;

  const partial = catalogue.filter((p) => nameKey(p.name).includes(name) || skuKey(p.sku).includes(key));
  return partial.length === 1 ? partial[0] : null;
}

/**
 * Items + the product each one resolved to, so preview and server agree.
 * Items that resolve to the same product merge — "RT30 5" and "Retatrutide 30mg
 * x 2" become one line of 7.
 */
export function resolveItems<T extends CatalogueProduct>(
  items: ParsedItem[],
  catalogue: T[],
): ResolvedItem<T>[] {
  const out: ResolvedItem<T>[] = [];
  const index = new Map<string, ResolvedItem<T>>();

  for (const item of items) {
    const product = findProduct(item.sku, catalogue);
    const key = product ? `p${product.id}` : `x${skuKey(item.sku) || item.sku.toLowerCase()}`;
    const existing = index.get(key);
    if (existing) {
      existing.qty += item.qty;
      existing.raw = `${existing.raw} + ${item.raw}`;
      continue;
    }
    const row: ResolvedItem<T> = { ...item, product, lineTotal: 0 };
    index.set(key, row);
    out.push(row);
  }

  for (const row of out) row.lineTotal = row.product ? Number((row.product.price * row.qty).toFixed(2)) : 0;
  return out;
}

/** Tiny Levenshtein for "did you mean" suggestions. */
function distance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m || !n) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (cur[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[n] ?? 0;
}

/** Closest catalogue SKUs for an unresolvable identifier, best first. */
export function suggestProducts(identifier: string, catalogue: CatalogueProduct[], limit = 3): string[] {
  const text = identifier
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!text) return [];
  const key = skuKey(identifier);

  const hits: { sku: string; score: number }[] = [];
  for (const p of catalogue) {
    const name = nameKey(p.name);
    const sku = skuKey(p.sku);
    let score = 99;
    if (sku === key || name === text) score = 0;
    else if (sku.startsWith(key) || name.startsWith(text)) score = 1;
    else if (sku.includes(key) || name.includes(text)) score = 2;
    else {
      const skuDistance = distance(key, sku);
      if (skuDistance <= 2) score = 3 + skuDistance / 10;
      else {
        const nameDistance = distance(text, name.slice(0, Math.max(text.length, 3)));
        if (nameDistance <= 2) score = 4 + nameDistance / 10;
      }
    }
    if (score < 99) hits.push({ sku: p.sku, score });
  }
  return hits
    .sort((a, b) => a.score - b.score || a.sku.localeCompare(b.sku))
    .slice(0, limit)
    .map((h) => h.sku);
}
