'use client';

import { useState } from 'react';
import { IconInfoCircle } from '@tabler/icons-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ADDRESS_FIELDS } from '@/features/orders/lib/parser';

const SAMPLE = `Name : Gus Tarrant
Address : 4322 McGinn Drive
Apt : 2B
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%-2rem)] p-0 max-w-170 sm:max-w-170">
          <DialogHeader className="border-b border-base-300 bg-base-200 px-6 py-4.5 rounded-t-2xl">
            <DialogTitle className="flex items-center gap-2 flex-row text-[12px] uppercase tracking-[0.09em] text-front-200">
              <IconInfoCircle size={16} className="text-front-300" />
              Parser rule book
            </DialogTitle>
            <DialogDescription className="sr-only">
              What the paste parser accepts, which address labels it recognizes, and how order lines are read.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 max-h-[80dvh] overflow-y-auto space-y-5 text-[12px] leading-5 p-4 text-front-200">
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
                <code>PHONE-NO =</code> are the same key. These are all recognized:
              </p>
              <ul className="space-y-1">
                {ADDRESS_FIELDS.map((f) => (
                  <li key={f.id} className="grid grid-cols-[92px_1fr] gap-2">
                    <span className="text-front-100">
                      {f.label}
                      {f.required ? <span className="text-danger"> *</span> : null}
                    </span>
                    <span className="text-front-300">{f.aliases.join(', ')}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-front-300">
                Anything else is reported as an ignored key. Fields marked * are required. Country is kept for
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
                <span>tb10 - 9</span>
                <span>MT1 --- 5</span>
                <span>BC-10 10</span>
                <span>Retatrutide 30mg x 2</span>
                <span>2 x TSM10</span>
              </div>
              <p className="mt-2 text-front-300">
                A line is refused when it has no quantity, no letters, a quantity of zero, or a quantity over 9999.
                Refused lines are listed under the ledger.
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
                Ambiguous input is refused — <code>BPC-157</code> matches three products, so say{' '}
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
        </DialogContent>
      </Dialog>
    </>
  );
}
