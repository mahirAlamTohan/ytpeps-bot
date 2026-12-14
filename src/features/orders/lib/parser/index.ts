/**
 * Bulk-order text parser.
 *
 * The shape customers paste:
 *
 *   Name : Gus Tarrant
 *   Address :4322 McGinn Drive
 *   City:Little River
 *   State:SC
 *   Postal code:29566
 *   country: USA
 *   phone no: +1 7604094153
 *
 *   Order
 *
 *     TSM10  x 2 KIT
 *     RT30  x 5 KIT
 *
 * Pure functions, no IO, no framework imports — the same module runs in the
 * browser form and in the server action, so the preview and what executes cannot
 * disagree. All vocabulary (field aliases, unit words, the Order keyword) lives
 * in ./config.
 */
import { ADDRESS_FIELDS, ADDRESS_FIELD_LABELS, REQUIRED_ADDRESS_FIELDS } from './config';
import { parseAddressBlock, splitBlocks } from './address';
import { parseOrderLines } from './lines';
import type { ParsedBulkOrder } from './types';

export * from './config';
export * from './types';
export { resolveItems, suggestProducts } from './lines';

/** The one function the app calls. */
export function parseBulkOrder(text: string | null | undefined): ParsedBulkOrder {
  const { addressLines, orderLines, cutAt } = splitBlocks(text);
  const { address, unknownLabels } = parseAddressBlock(addressLines);
  const { items, rejected } = parseOrderLines(orderLines);

  const warnings: string[] = [];
  for (const field of ADDRESS_FIELDS) {
    if (!field.required) continue;
    if (!address[field.id]) {
      warnings.push(`You're missing ${field.hint} — add a line like "${field.example}"`);
    }
  }
  if (items.length === 0) {
    warnings.push('No order lines found — put one item per line under a line that just says "Order", e.g. "RT30 5"');
  }
  if (unknownLabels.length) {
    warnings.push(
      `Ignored key(s): ${[...new Set(unknownLabels)].join(', ')} — recognised labels are ${ADDRESS_FIELD_LABELS.join(', ')}`,
    );
  }
  if (rejected.length) {
    warnings.push(
      `Couldn't read: ${rejected.join(' | ')} — each line needs a product and a quantity, e.g. "RT30 5" or "Retatrutide 30mg x 2"`,
    );
  }
  if (cutAt === 'none') {
    warnings.push('No "Order" line — the whole text was read as an address. Add a line that just says Order.');
  }

  return {
    address,
    items,
    warnings,
    unknownKeys: [...new Set(unknownLabels)],
    separator: cutAt,
    ok: REQUIRED_ADDRESS_FIELDS.every((field) => Boolean(address[field])) && items.length > 0,
  };
}
