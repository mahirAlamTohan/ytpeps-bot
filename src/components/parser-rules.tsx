'use client';

import { useEffect, useState } from 'react';
import { IconInfoCircle, IconX } from '@tabler/icons-react';

const ADDRESS_KEYS: { field: string; aliases: string }[] = [
  { field: 'name', aliases: 'name, full name, customer name, recipient, ship to, buyer' },
  { field: 'address', aliases: 'address, street, address line 1, house, building, road, addr' },
  { field: 'apt', aliases: 'apt, apartment, flat, suite, unit, floor, address line 2' },
  { field: 'city', aliases: 'city, town, suburb, district, locality, area' },
  { field: 'state', aliases: 'state, province, region, county, emirate, governorate' },
  { field: 'postal code', aliases: 'postal code, post code, zip, zip code, pin, pincode' },
  { field: 'country', aliases: 'country, nation' },
  { field: 'phone', aliases: 'phone, phone no, telephone, tel, mobile, cell, whatsapp, contact, landline' },
];

const SAMPLE = `Name : Gus Tarrant
Address : 4322 McGinn Drive
City : Little River
State : SC
Postal code : 29566
phone no: +1 7604094153

Order

RT30 5
TSM10 x 2 KIT
Retatrutide 30mg --- 4`;

/**
 * The rule book behind the (i) beside the Intake header: what the paste parser
 * accepts, what it refuses, and what the numbers mean.
 */
export function ParserRules() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="How the order parser works"
        title="Rule book — how the parser reads a paste"
        className="grid size-5 place-items-center rounded-sm border border-base-300 text-front-300 transition-colors hover:border-primary-400 hover:text-front-100"
      >
        <IconInfoCircle size={12} />
      </button>

      {open ? (
        <div className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto px-4 py-[8vh]">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close the rule book"
            onClick={() => setOpen(false)}
            className="absolute inset-0 cursor-default bg-black/55 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Parser rule book"
            className="relative w-full max-w-[640px] animate-[pop-in_140ms_ease-out] rounded-lg border border-base-300 bg-base-100 shadow-2xl shadow-black/40"
          >
            <header className="flex items-center gap-2 border-b border-base-300 bg-base-200 px-4 py-2.5">
              <IconInfoCircle size={16} className="text-front-300" />
              <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Parser rule book</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="ml-auto grid size-6 place-items-center rounded-sm text-front-300 transition-colors hover:bg-base-300 hover:text-front-100"
              >
                <IconX size={14} />
              </button>
            </header>

            <div className="max-h-[70vh] space-y-5 overflow-y-auto px-4 py-4 text-[12px] leading-5 text-front-200">
              <section>
                <h3 className="micro mb-1.5 text-front-100">The shape</h3>
                <pre className="overflow-x-auto rounded-md border border-base-300 bg-base-200 p-3 font-mono text-[11px] leading-5 text-front-200">
                  {SAMPLE}
                </pre>
                <p className="mt-1.5 text-front-300">
                  Address first, one <code>label : value</code> per line. Then a line that is just <code>Order</code>.
                  Then the items, one per line (commas work too).
                </p>
              </section>

              <section>
                <h3 className="micro mb-1.5 text-front-100">Address labels</h3>
                <p className="mb-2 text-front-300">
                  Case, spacing and punctuation do not matter — <code>Phone No:</code>, <code>phone no :</code> and{' '}
                  <code>PHONE-NO =</code> are the same key. These are all recognised:
                </p>
                <ul className="space-y-1">
                  {ADDRESS_KEYS.map((k) => (
                    <li key={k.field} className="grid grid-cols-[92px_1fr] gap-2">
                      <span className="text-front-100">{k.field}</span>
                      <span className="text-front-300">{k.aliases}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-front-300">
                  Anything else is reported as an ignored key rather than dropped silently. Country is kept for
                  reference; the store has no country field.
                </p>
              </section>

              <section>
                <h3 className="micro mb-1.5 text-front-100">Order lines</h3>
                <p className="text-front-300">
                  The <strong className="text-front-100">last number</strong> on the line is the quantity. Everything
                  before it is the product — a SKU or a name.
                </p>
                <div className="mt-2 grid gap-1 font-mono text-[11px] text-front-200 sm:grid-cols-2">
                  <span>RT30 5</span>
                  <span>RT30 x 5 KIT</span>
                  <span>tc10 - 9</span>
                  <span>MT2 --- 5</span>
                  <span>BPC-157 10</span>
                  <span>Retatrutide 30mg x 2</span>
                  <span>2 x TSM10</span>
                  <span>TSM10, 4 pcs</span>
                </div>
                <p className="mt-2 text-front-300">
                  A line is refused when it has no quantity, no letters, a quantity of zero, or a quantity over 9999.
                  Refused lines are listed under the ledger, never silently dropped.
                </p>
              </section>

              <section>
                <h3 className="micro mb-1.5 text-front-100">How a product is matched</h3>
                <ol className="ml-4 list-decimal space-y-1 text-front-300">
                  <li>
                    exact SKU, ignoring case and punctuation (<code>rt-30</code> → RT30)
                  </li>
                  <li>
                    exact product name (<code>Retatrutide 30mg</code>)
                  </li>
                  <li>a partial name, but only when exactly one product matches</li>
                </ol>
                <p className="mt-2 text-front-300">
                  Ambiguous input is refused, never guessed — <code>BPC-157</code> matches three products, so say{' '}
                  <code>BPC-157 10mg</code> or <code>BC10</code>. Two lines for the same product merge into one.
                </p>
              </section>

              <section>
                <h3 className="micro mb-1.5 text-front-100">Shortcuts</h3>
                <ul className="space-y-1 text-front-300">
                  <li>
                    <kbd className="rounded-sm border border-base-300 px-1 text-[10px]">Ctrl /</kbd> or{' '}
                    <kbd className="rounded-sm border border-base-300 px-1 text-[10px]">⌘ /</kbd> — open the catalogue
                    palette and insert a SKU without typing it
                  </li>
                  <li>
                    <strong className="text-front-100">Example</strong> — load the paste from Settings
                  </li>
                  <li>
                    <strong className="text-front-100">Add item</strong> — same palette as the shortcut
                  </li>
                </ul>
              </section>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
