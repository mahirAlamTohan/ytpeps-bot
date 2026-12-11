/**
 * Bulk-order text parser.
 *
 * The shape customers paste:
 *
 *   Name : Gus Tarrant
 *   Address :4322 McGinn Drive
 *   City:Little River
 *   State:SC 2
 *   Postal code:9566
 *   country: USA
 *   phone no: +1 7604094153
 *
 *   Order
 *
 *     TSM10  x 2 KIT
 *     RT30  x 5 KIT
 *     RT10 x  2 KIT
 *     TR20  x 2KIT
 *
 * Rules the user set:
 *   1. Normalise the text: collapse spacing, drop zero-width chars, trim lines.
 *   2. Cut at the LAST standalone "order" word — everything above is the address,
 *      everything below is the order list.
 *   3. Address lines are `key : value`; the key is matched loosely.
 *   4. Order lines are `<sku> x <qty> [kit|kits]`, one per line for now; a
 *      comma-separated list must work too, because that is where this is going.
 *
 * Pure function, no imports, no IO — same file is used by the browser form and by
 * the server action, so preview and execution can never disagree.
 */

const KEY_ALIASES = {
  // who it is for
  name: 'name',
  fullname: 'name',
  fullnameofcustomer: 'name',
  customername: 'name',
  recipient: 'name',
  recipientname: 'name',
  receivername: 'name',
  toname: 'name',
  shipto: 'name',
  buyername: 'name',
  orderfor: 'name',
  // street
  address: 'street',
  addr: 'street',
  street: 'street',
  streetaddress: 'street',
  addressline: 'street',
  addressline1: 'street',
  address1: 'street',
  line1: 'street',
  house: 'street',
  houseno: 'street',
  housenumber: 'street',
  building: 'street',
  buildingname: 'street',
  road: 'street',
  // apartment / unit
  apt: 'apt',
  apartment: 'apt',
  appartment: 'apt',
  flat: 'apt',
  flatno: 'apt',
  suite: 'apt',
  unit: 'apt',
  unitno: 'apt',
  floor: 'apt',
  level: 'apt',
  addressline2: 'apt',
  address2: 'apt',
  // city
  city: 'city',
  town: 'city',
  suburb: 'city',
  district: 'city',
  locality: 'city',
  area: 'city',
  // state / province
  state: 'region',
  province: 'region',
  region: 'region',
  county: 'region',
  emirate: 'region',
  governorate: 'region',
  // postal
  postal: 'postalCode',
  postalcode: 'postalCode',
  postcode: 'postalCode',
  postcodezip: 'postalCode',
  zip: 'postalCode',
  zipcode: 'postalCode',
  pin: 'postalCode',
  pincode: 'postalCode',
  pinno: 'postalCode',
  // country
  country: 'country',
  nation: 'country',
  // phone — the messiest field by far
  phone: 'phone',
  phoneno: 'phone',
  phonenumber: 'phone',
  phonenum: 'phone',
  tel: 'phone',
  telno: 'phone',
  telephone: 'phone',
  telephoneno: 'phone',
  telephonenumber: 'phone',
  mobile: 'phone',
  mobileno: 'phone',
  mobilenumber: 'phone',
  mob: 'phone',
  cell: 'phone',
  cellno: 'phone',
  cellphone: 'phone',
  whatsapp: 'phone',
  whatsappno: 'phone',
  whatsappnumber: 'phone',
  contact: 'phone',
  contactno: 'phone',
  contactnumber: 'phone',
  handphone: 'phone',
  landline: 'phone',
  ph: 'phone',
};

/** One example per field, used in the "you forgot X" messages. */
const FIELD_EXAMPLES = {
  name: 'Name : Gus Tarrant',
  street: 'Address : 4322 McGinn Drive',
  apt: 'Apt : Unit 4B',
  city: 'City : Little River',
  region: 'State : SC',
  postalCode: 'Postal code : 29566',
  country: 'country : USA',
  phone: 'phone no: +1 7604094153',
};

const FIELD_HINTS = {
  name: 'the customer name',
  street: 'the street address',
  apt: 'the apartment/unit',
  city: 'the city',
  region: 'the state/province',
  postalCode: 'the postal code',
  country: 'the country',
  phone: 'a phone number',
};

const REQUIRED_FIELDS = ['name', 'street', 'city', 'postalCode', 'phone'];

export function normaliseText(input) {
  return String(input ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .trim();
}

const keyOf = (label) =>
  String(label)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/**
 * Split the pasted blob into the address block and the order block.
 * The cut is the LAST line that is exactly the word "order" (any case, optional
 * trailing colon/punctuation). If there is none, fall back to the first line
 * whose key is not an address key — that keeps older pastes working.
 */
function splitBlocks(text) {
  const lines = normaliseText(text).split('\n');
  let cut = -1;
  let inline = null;
  for (let i = 0; i < lines.length; i++) {
    if (/^order[\s:.\-–—]*$/i.test(lines[i])) {
      cut = i;
      inline = null;
      continue;
    }
    // "Order: TSM10 x 2, RT30 x 5" — items starting on the keyword line itself
    const sameLine = lines[i].match(/^order\s*[:：]\s*(.+)$/i);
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

  // no "order" line: the first line that has no colon starts the item list
  const firstBare = lines.findIndex((line, idx) => idx > 0 && line && !line.includes(':'));
  if (firstBare > 0) {
    return {
      addressLines: lines.slice(0, firstBare).filter(Boolean),
      orderLines: lines.slice(firstBare).filter(Boolean),
      cutAt: 'first-non-key-line',
    };
  }
  return { addressLines: lines.filter(Boolean), orderLines: [], cutAt: 'none' };
}

function parseAddress(lines) {
  const address = { name: '', street: '', apt: '', city: '', region: '', postalCode: '', phone: '', country: '' };
  const unknown = [];
  const seen = [];

  for (const line of lines) {
    // `key : value`, `key: value` and `key = value` are all accepted.
    const m = line.match(/^([^:：=]{1,40})\s*[:：=]\s*(.*)$/);
    if (!m) {
      // A bare line inside the address block is usually a continuation (street
      // address that wrapped). Append it rather than lose it.
      if (address.street) address.street = `${address.street} ${line}`;
      else if (address.name) address.street = line;
      else address.name = line;
      continue;
    }
    const rawKey = m[1].trim();
    const value = m[2].replace(/\s+/g, ' ').trim();
    const field = KEY_ALIASES[keyOf(rawKey)];
    if (!field) {
      unknown.push(rawKey);
      continue;
    }
    if (field === 'phone') {
      address.phone = value;
    } else {
      address[field] = value;
    }
    seen.push(field);
  }

  return { address, unknown, seen };
}

/**
 * `<identifier> <qty>` where identifier is a SKU or a product name and the
 * quantity is the last number on the line. Accepted shapes (all equivalent):
 *
 *   TSM10 x 2 KIT      TSM10 2      tc10 - 9      MT2 --- 5
 *   RT30 × 5 kits      BPC-157 10   Retatrutide 30mg x 2
 *   2 x TSM10          TSM10, 4 pcs
 *
 * Strict on purpose: a line without a quantity, or whose identifier has no
 * letters, is rejected instead of guessed at.
 */
const NOISE = new Set([
  'kit',
  'kits',
  'pcs',
  'pc',
  'unit',
  'units',
  'box',
  'boxes',
  'vial',
  'vials',
  'pack',
  'packs',
  'bottle',
  'bottles',
  'qty',
  'quantity',
  'x',
  'by',
  '-',
  '–',
  '—',
  '*',
  '@',
]);

const SEPARATOR = /^(?:[-–—_.:=+*@/]+|x|×|by)$/i;
const QTY_SUFFIX = /(kits?|pcs?|units?|boxes?|vials?|packs?|bottles?)$/i;

const strip = (token) => String(token).replace(/^[^\w]+|[^\w]+$/g, '');
const isSeparator = (token) => SEPARATOR.test(token);

export function parseOrderLine(line) {
  const raw = String(line ?? '').trim();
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
  while (tokens.length > 1 && NOISE.has(strip(tokens.at(-1)).toLowerCase())) tokens.pop();
  if (tokens.length < 2) return null;

  const lastQty = strip(tokens.at(-1)).replace(QTY_SUFFIX, '');
  const firstQty = strip(tokens[0]).replace(QTY_SUFFIX, '');

  let qty;
  let idTokens;
  if (/^\d{1,5}$/.test(lastQty)) {
    qty = Number(lastQty);
    idTokens = tokens.slice(0, -1);
  } else if (/^\d{1,5}$/.test(firstQty)) {
    // "2 x TSM10" — quantity first, identifier after
    qty = Number(firstQty);
    idTokens = tokens.slice(1);
  } else {
    return null;
  }

  while (idTokens.length && isSeparator(idTokens[0])) idTokens.shift();
  while (idTokens.length && isSeparator(idTokens.at(-1))) idTokens.pop();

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

/** `TSM10` / `tsm 10` / `BPC-157` → comparison key. */
function skuKey(value) {
  return String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** `Retatrutide 30mg` → `retatrutide 30mg` for name comparisons. */
function nameKey(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Resolve a pasted identifier against the local catalogue: exact SKU first,
 * then exact name, then a unique partial name. Ambiguity resolves to null so
 * the UI can ask instead of guessing.
 */
export function findProduct(identifier, catalogue) {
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
  // Only a single candidate may resolve. A prefix rule here used to pick a
  // product whose *name* happened to start with the typed text while two other
  // SKUs matched just as well — refusing is honest, guessing is not.
  return partial.length === 1 ? partial[0] : null;
}

/**
 * Items + the product each one resolved to, so preview and server agree.
 * Items that resolve to the same product merge — "RT30 5" and
 * "Retatrutide 30mg x 2" become one line of 7 when they are the same product.
 */
export function resolveItems(items, catalogue) {
  const out = [];
  const index = new Map();

  for (const item of items) {
    const product = findProduct(item.sku, catalogue);
    const key = product ? `p${product.id}` : `x${skuKey(item.sku) || item.sku.toLowerCase()}`;
    const existing = index.get(key);
    if (existing) {
      existing.qty += item.qty;
      existing.raw = `${existing.raw} + ${item.raw}`;
      continue;
    }
    const row = { ...item, product, lineTotal: 0 };
    index.set(key, row);
    out.push(row);
  }

  for (const row of out) row.lineTotal = row.product ? Number((row.product.price * row.qty).toFixed(2)) : 0;
  return out;
}

function parseOrderLines(lines) {
  // Newlines are the current separator; commas (and semicolons) are the future
  // one, so both are split on.
  const chunks = lines
    .flatMap((line) => line.split(/[,;]+/))
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  const items = [];
  const rejected = [];
  const merged = new Map();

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

  for (const item of merged.values()) {
    if (item.qty > 0) items.push(item);
    else rejected.push(item.raw);
  }
  return { items, rejected };
}

/** Tiny Levenshtein for "did you mean" suggestions. */
function distance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m || !n) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Closest catalogue SKUs for an unresolvable identifier, best first. */
export function suggestProducts(identifier, catalogue, limit = 3) {
  const text = String(identifier ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!text) return [];
  const key = skuKey(identifier);

  const hits = [];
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

/**
 * The one function the app calls.
 * @param {string} text
 * @returns {{address: object, items: {sku: string, qty: number, raw: string}[],
 *            warnings: string[], unknownKeys: string[], separator: string, ok: boolean}}
 */
export function parseBulkOrder(text) {
  const { addressLines, orderLines, cutAt } = splitBlocks(text);
  const { address, unknown } = parseAddress(addressLines);
  const { items, rejected } = parseOrderLines(orderLines);

  const warnings = [];
  for (const field of REQUIRED_FIELDS) {
    if (!address[field]) {
      warnings.push(`You're missing ${FIELD_HINTS[field]} — add a line like "${FIELD_EXAMPLES[field]}"`);
    }
  }
  if (!items.length) {
    warnings.push('No order lines found — put one item per line under a line that just says "Order", e.g. "RT30 5"');
  }
  if (unknown.length) {
    warnings.push(
      `Ignored key(s): ${[...new Set(unknown)].join(', ')} — recognised labels are name, address, apt, city, state, postal code, country, phone`,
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
    unknownKeys: [...new Set(unknown)],
    separator: cutAt,
    ok: REQUIRED_FIELDS.every((f) => Boolean(address[f])) && items.length > 0,
  };
}
