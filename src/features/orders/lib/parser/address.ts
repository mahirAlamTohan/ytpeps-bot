import { ORDER_KEYWORD_INLINE, ORDER_KEYWORD_LINE, fieldForLabel } from './config';
import { EMPTY_ADDRESS, type BlockSource, type ParsedAddress } from './types';

/** Collapse spacing, drop zero-width characters, normalise newlines, trim lines. */
function normaliseText(input: string | null | undefined): string {
  return (input ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .trim();
}

export type Blocks = { addressLines: string[]; orderLines: string[]; cutAt: BlockSource };

/**
 * Split the pasted blob into the address block and the order block.
 *
 * The cut is the LAST line that is the word "order" (any case, optional trailing
 * punctuation), or an "Order: …" line that starts the items inline. Without one,
 * the first line that has no colon starts the item list.
 */
export function splitBlocks(text: string | null | undefined): Blocks {
  const lines = normaliseText(text).split('\n');
  let cut = -1;
  let inline: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    if (ORDER_KEYWORD_LINE.test(lines[i])) {
      cut = i;
      inline = null;
      continue;
    }
    const sameLine = ORDER_KEYWORD_INLINE.exec(lines[i]);
    if (sameLine) {
      cut = i;
      inline = sameLine[1];
    }
  }

  if (cut >= 0) {
    const rest = lines.slice(cut + 1).filter(Boolean);
    return {
      addressLines: lines.slice(0, cut).filter(Boolean),
      orderLines: inline ? [inline, ...rest] : rest,
      cutAt: 'order-keyword',
    };
  }

  const firstBare = lines.findIndex((line, idx) => idx > 0 && line !== '' && !line.includes(':'));
  if (firstBare > 0) {
    return {
      addressLines: lines.slice(0, firstBare).filter(Boolean),
      orderLines: lines.slice(firstBare).filter(Boolean),
      cutAt: 'first-non-key-line',
    };
  }
  return { addressLines: lines.filter(Boolean), orderLines: [], cutAt: 'none' };
}

const LABEL_VALUE = /^([^:：=]{1,40})\s*[:：=]\s*(.*)$/;

export type ParsedAddressBlock = {
  address: ParsedAddress;
  unknownLabels: string[];
  seen: string[];
};

/**
 * `key : value` lines → an address. A bare line inside the block is treated as
 * a wrapped continuation of the street (or the name when it is the first line)
 * rather than discarded.
 */
export function parseAddressBlock(lines: string[]): ParsedAddressBlock {
  const address: ParsedAddress = { ...EMPTY_ADDRESS };
  const unknownLabels: string[] = [];
  const seen: string[] = [];

  for (const line of lines) {
    const match = LABEL_VALUE.exec(line);
    if (!match) {
      if (address.street) address.street = `${address.street} ${line}`;
      else if (address.name) address.street = line;
      else address.name = line;
      continue;
    }

    const rawLabel = match[1].trim();
    const value = match[2].replace(/\s+/g, ' ').trim();
    const field = fieldForLabel(rawLabel);
    if (!field) {
      unknownLabels.push(rawLabel);
      continue;
    }
    address[field] = value;
    seen.push(field);
  }

  return { address, unknownLabels, seen };
}
