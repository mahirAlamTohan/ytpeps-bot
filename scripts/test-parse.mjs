/**
 * Verification for the bulk-order parser.
 *   node scripts/test-parse.mjs
 */
import assert from 'node:assert/strict';
import {
  parseBulkOrder,
  normaliseText,
  parseOrderLine,
  findProduct,
  resolveItems,
  suggestProducts,
} from '../src/lib/parse-order.mjs';

let passed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed++;
    console.log(`  ok   ${name}`);
  } catch (err) {
    console.error(`  FAIL ${name}\n       ${err.message}`);
    process.exitCode = 1;
  }
};

const SAMPLE = `Name : Gus Tarrant
Address :4322 McGinn Drive
City:Little River
State:SC 2
Postal code:9566
country: USA
phone no: +1 7604094153

Order

  TSM10  x 2 KIT
  RT30  x 5 KIT
  RT10 x  2 KIT
  TR20  x 2KIT`;

check('the real customer paste parses end to end', () => {
  const r = parseBulkOrder(SAMPLE);
  assert.equal(r.ok, true, 'should be ready to order');
  assert.deepEqual(r.address, {
    name: 'Gus Tarrant',
    street: '4322 McGinn Drive',
    apt: '',
    city: 'Little River',
    region: 'SC 2',
    postalCode: '9566',
    phone: '+1 7604094153',
    country: 'USA',
  });
  assert.deepEqual(
    r.items.map((i) => [i.sku, i.qty]),
    [
      ['TSM10', 2],
      ['RT30', 5],
      ['RT10', 2],
      ['TR20', 2],
    ],
  );
});

check('messy spacing and zero-width characters do not break it', () => {
  const messy = SAMPLE.replace(/ /g, '  ').replace('RT30', 'RT30\u200b').replace(/\n/g, '\r\n');
  const r = parseBulkOrder(messy);
  assert.equal(r.ok, true);
  assert.equal(r.items.length, 4);
  assert.equal(r.address.city, 'Little River');
});

check('comma-separated item list (the planned format)', () => {
  const r = parseBulkOrder(
    `Name: A B\nAddress: 1 Road\nCity: Town\nPostal code: 12345\nPhone: +1 555\nOrder: TSM10 x 2 KIT, RT30 x 5 KIT, RT10 x 2 KIT`,
  );
  assert.equal(r.items.length, 3);
  assert.deepEqual(
    r.items.map((i) => i.qty),
    [2, 5, 2],
  );
});

check('"Order:" with a colon still cuts in the right place', () => {
  const r = parseBulkOrder(`Name : X\nAddress :1 St\nCity:C\nPostal code:9\nphone:1\nOrder:\nRT30 x 1`);
  assert.equal(r.items.length, 1);
  assert.equal(r.address.name, 'X');
});

check('duplicate SKUs merge instead of duplicating a cart line', () => {
  const r = parseBulkOrder(`Name: X\nAddress: 1\nCity: C\nPostal code: 1\nphone: 1\nOrder\nRT30 x 2\nRT30 x 3`);
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].qty, 5);
});

check('missing fields are reported, not silently dropped', () => {
  const r = parseBulkOrder(`Name: X\nOrder\nRT30 x 1`);
  assert.equal(r.ok, false);
  assert.ok(r.warnings.some((w) => /missing the street address/i.test(w)));
  assert.ok(r.warnings.some((w) => /missing the postal code/i.test(w)));
});

check('unknown address keys are surfaced', () => {
  const r = parseBulkOrder(`Name: X\nCompany: ACME\nAddress: 1\nCity: C\nPostal code: 1\nphone: 1\nOrder\nRT30 x 1`);
  assert.ok(r.unknownKeys.includes('Company'));
  assert.equal(r.ok, true);
});

check('quantity without an "x" still reads', () => {
  assert.deepEqual(parseOrderLine('TSM10 4 KIT'), { sku: 'TSM10', qty: 4, raw: 'TSM10 4 KIT' });
  assert.deepEqual(parseOrderLine('rt10 × 2 kits'), { sku: 'RT10', qty: 2, raw: 'rt10 × 2 kits' });
  assert.equal(parseOrderLine('just some words'), null);
});

check('the wide shapes: sku/qty, dash, triple dash, name', () => {
  assert.deepEqual(parseOrderLine('TC10 x 10 Kit'), { sku: 'TC10', qty: 10, raw: 'TC10 x 10 Kit' });
  assert.deepEqual(parseOrderLine('TC10 5'), { sku: 'TC10', qty: 5, raw: 'TC10 5' });
  assert.deepEqual(parseOrderLine('tc10 - 9'), { sku: 'TC10', qty: 9, raw: 'tc10 - 9' });
  assert.deepEqual(parseOrderLine('MT2 --- 5'), { sku: 'MT2', qty: 5, raw: 'MT2 --- 5' });
  assert.deepEqual(parseOrderLine('BPC-157 x 3'), { sku: 'BPC-157', qty: 3, raw: 'BPC-157 x 3' });
  assert.deepEqual(parseOrderLine('2 x TSM10'), { sku: 'TSM10', qty: 2, raw: '2 x TSM10' });
  const named = parseOrderLine('Retatrutide 30mg x 2');
  assert.equal(named.sku, 'Retatrutide 30mg');
  assert.equal(named.qty, 2);
});

check('the parser is strict about nonsense', () => {
  assert.equal(parseOrderLine('TSM10'), null, 'no quantity');
  assert.equal(parseOrderLine('x 5'), null, 'no identifier');
  assert.equal(parseOrderLine('5'), null, 'quantity only');
  assert.equal(parseOrderLine('--- 5'), null, 'separator only');
  assert.equal(parseOrderLine('TSM10 x 0'), null, 'zero quantity');
  assert.equal(parseOrderLine('TSM10 two'), null, 'word quantity');
  assert.equal(parseOrderLine('TSM10 999999'), null, 'absurd quantity');
});

check('identifiers resolve by SKU and by name, and only uniquely', () => {
  const catalogue = [
    { id: 1, sku: 'RT30', name: 'Retatrutide 30mg', price: 85, stock: 10 },
    { id: 2, sku: 'RT10', name: 'Retatrutide 10mg', price: 42, stock: 10 },
    { id: 3, sku: 'TSM10', name: 'Tesamorelin 10mg', price: 110, stock: 5 },
  ];
  assert.equal(findProduct('rt-30', catalogue)?.id, 1, 'sku with punctuation');
  assert.equal(findProduct('Retatrutide 30mg', catalogue)?.id, 1, 'exact name');
  assert.equal(findProduct('tesamorelin', catalogue)?.id, 3, 'unique partial name');
  assert.equal(findProduct('Retatrutide', catalogue), null, 'ambiguous partial name');
  assert.equal(findProduct('nope', catalogue), null, 'unknown');

  const resolved = resolveItems([{ sku: 'RT30', qty: 2, raw: 'RT30 2' }], catalogue);
  assert.equal(resolved[0].lineTotal, 170);
});

check('normaliseText collapses runs of spaces but keeps line breaks', () => {
  assert.equal(normaliseText('  a   b \n\n  c\t'), 'a b\n\nc');
});

check('address labels are matched loosely (phone / telephone / phone no / PHONE-NO)', () => {
  const variants = [
    'Phone : +1 555 0100',
    'telephone: +1 555 0100',
    'phone no: +1 555 0100',
    'PHONE NO : +1 555 0100',
    'PHONE-NO = +1 555 0100',
    'Mobile No: +1 555 0100',
    'whatsapp: +1 555 0100',
    'contact number: +1 555 0100',
    'tel: +1 555 0100',
  ];
  for (const line of variants) {
    const parsed = parseBulkOrder(
      [`Name: X`, `Address: 1 St`, `City: C`, `Postal code: 9`, line, `Order`, `RT30 5`].join(String.fromCharCode(10)),
    );
    assert.equal(parsed.address.phone, '+1 555 0100', `phone not read from "${line}"`);
    assert.equal(parsed.ok, true, `not ready for "${line}"`);
  }
});

check('missing fields come back as instructions, not field names', () => {
  const r = parseBulkOrder(['Name: X', 'Order', 'RT30 5'].join(String.fromCharCode(10)));
  const text = r.warnings.join(' | ');
  assert.match(text, /missing the street address/i);
  assert.match(text, /add a line like "Address :/);
  assert.match(text, /missing the postal code/i);
  assert.match(text, /missing a phone number/i);
  assert.doesNotMatch(text, /Missing postalCode/);
});

check('an unknown product suggests something close', () => {
  const catalogue = [
    { id: 1, sku: 'RT30', name: 'Retatrutide 30mg', price: 85, stock: 10 },
    { id: 2, sku: 'TSM10', name: 'Tesamorelin 10mg', price: 110, stock: 5 },
  ];
  assert.deepEqual(suggestProducts('rt3', catalogue), ['RT30']);
  assert.ok(suggestProducts('TSM0', catalogue).includes('TSM10'));
  assert.deepEqual(suggestProducts('zzz', catalogue), []);
});

/* ---- abuse: the parser must never throw, whatever a customer pastes ---- */

const NL = String.fromCharCode(10);
const block = (addr, items) => [...addr, 'Order', ...items].join(NL);
const good = ['Name: X', 'Address: 1 St', 'City: C', 'Postal code: 9', 'phone no: +1 555 0100'];

check('abuse: empty and whitespace pastes are refusals, not crashes', () => {
  for (const input of ['', '   ', NL + NL + NL, '\t\t']) {
    const r = parseBulkOrder(input);
    assert.equal(r.ok, false);
    assert.ok(r.warnings.length > 0, 'should say something helpful');
  }
});

check('abuse: only the separator word', () => {
  const r = parseBulkOrder(block([], []));
  assert.equal(r.ok, false);
  assert.match(r.warnings.join(' '), /address|name|phone/i);
});

check('abuse: 100k characters does not hang or throw', () => {
  const junk = 'A'.repeat(100_000);
  const started = Date.now();
  const r = parseBulkOrder(block(good, ['RT30 2']) + NL + junk);
  assert.ok(Date.now() - started < 3000, 'parser too slow');
  assert.equal(typeof r.ok, 'boolean');
});

check('abuse: null bytes and RTL override survive', () => {
  const messy = block(
    ['Name: A' + String.fromCharCode(0) + 'B', 'Address: 1 St' + String.fromCharCode(0x202e) + 'evil', 'City: C', 'Postal code: 9', 'phone: 5550100'],
    ['RT30' + String.fromCharCode(0) + ' 2'],
  );
  const r = parseBulkOrder(messy);
  assert.equal(typeof r.ok, 'boolean');
  assert.ok(Array.isArray(r.items));
});

check('abuse: HTML and SQL in the address stay inert strings', () => {
  const hostile = block(
    ['Name: <script>alert(1)</script>', "Address: 1 DROP TABLE orders; --", 'City: C', 'Postal code: 9', 'phone: 5550100'],
    ['RT30 1'],
  );
  const r = parseBulkOrder(hostile);
  assert.match(r.address.name, /<script>/, 'text is preserved verbatim');
  assert.match(r.address.street, /DROP TABLE/);
});

check('abuse: absurd quantities are refused, not multiplied', () => {
  for (const qty of ['0', '99999999999999', '1e9']) {
    const r = parseBulkOrder(block(good, ['RT30 ' + qty]));
    assert.equal(r.items.length, 0, 'qty ' + qty + ' should be rejected');
  }
  // a dash is a separator, so "-3" is the same line as "3"
  assert.equal(parseBulkOrder(block(good, ['RT30 -3'])).items[0].qty, 3);
});

check('abuse: 200 duplicate lines merge into one sensible item', () => {
  const r = parseBulkOrder(block(good, Array.from({ length: 200 }, () => 'RT30 1')));
  assert.equal(r.items.length, 1, 'one line after merge');
  assert.equal(r.items[0].qty, 200, 'quantities sum');
});

check('abuse: a 10k-character SKU is rejected quietly', () => {
  const r = parseBulkOrder(block(good, ['Z'.repeat(10_000) + ' 1']));
  assert.equal(r.items.length, 0);
  assert.equal(typeof r.ok, 'boolean');
});

check('abuse: emoji and accents survive the round trip', () => {
  const r = parseBulkOrder(
    block(['Name: Zoe 🧪', 'Address: 1 St', 'City: C', 'Postal code: 9', 'phone: 5550100'], ['RT30 1']),
  );
  assert.match(r.address.name, /🧪/);
  assert.equal(r.ok, true);
});

check('abuse: mixed CRLF/LF and stray tabs', () => {
  const input = ['Name: X', 'Address: 1 St', 'City: C', 'Postal code: 9', 'phone: 5550100', 'Order', 'RT30\t2'].join(
    String.fromCharCode(13) + NL,
  );
  const r = parseBulkOrder(input);
  assert.equal(r.items[0].qty, 2);
});

console.log(`\n${passed} check(s) passed`);
