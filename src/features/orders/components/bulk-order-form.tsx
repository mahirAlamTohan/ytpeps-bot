'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { IconUserCircle, IconMapPin, IconBulb, IconEraser, IconSend, IconPlus } from '@tabler/icons-react';
import { parseBulkOrder, resolveItems, suggestProducts } from '@/features/orders/lib/parser';
import { submitBulkOrder } from '@/features/orders/server/actions';
import { initialState, type BulkState } from '@/features/orders/server/state';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Dropdown } from '@/components/ui/dropdown';
import { ProductPalette } from '@/features/orders/components/product-palette';
import { ParserRules } from '@/features/orders/components/parser-rules';
import { money } from '@/lib/format';
import { Spinner } from '@/components/ui/spinner';
import {
  clearDraft,
  goToLogin,
  loadDraft,
  rememberDraft,
  saveDraft,
  sessionAlive,
  takeDraft,
} from '@/features/auth/lib/client-session';

const DRAFT_KEY = 'pilljot.draft.paste';

type Catalogue = { id: number; sku: string; name: string; price: number; stock: number };
type Account = { label: string; emailMasked: string } | null;
type Address = {
  id: number;
  label: string | null;
  name: string;
  street: string;
  apt: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
  phone: string | null;
  isDefault: boolean;
};

function addressBlock(a: Address) {
  return [
    `Name : ${a.name}`,
    `Address :${a.street}${a.apt ? ` ${a.apt}` : ''}`,
    `City:${a.city}`,
    a.region ? `State:${a.region}` : null,
    a.postalCode ? `Postal code:${a.postalCode}` : null,
    a.phone ? `phone no: ${a.phone}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export function BulkOrderForm({
  catalogue,
  retired = [],
  account,
  addressBook,
  ordersEnabled,
  exampleText,
  freight,
}: {
  catalogue: Catalogue[];
  /** SKUs the store stopped selling — kept out of the parse so the ledger can say why. */
  retired?: string[];
  account: Account;
  addressBook: Address[];
  ordersEnabled: boolean;
  exampleText: string;
  freight: { fee: number; freeAt: number };
}) {
  const [text, setText] = useState('');
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [restored, setRestored] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const paste = useRef<HTMLTextAreaElement>(null);
  const [state, formAction, pending] = useActionState<BulkState, FormData>(submitBulkOrder, initialState);

  // The intake survives navigation, reloads and a sign-in round trip: the
  // session hand-off (sessionStorage) is preferred once, the local draft
  // (localStorage) is the standing copy on this device.
  useEffect(() => {
    const draft = takeDraft(DRAFT_KEY) || loadDraft(DRAFT_KEY);
    if (draft) {
      setText(draft);
      setRestored(true);
    }
    setDraftLoaded(true);
  }, []);

  useEffect(() => {
    if (draftLoaded) saveDraft(DRAFT_KEY, text);
  }, [text, draftLoaded]);

  // A placed order is done — the stored paste stops being a draft.
  useEffect(() => {
    if (state.status === 'placed') clearDraft(DRAFT_KEY);
  }, [state.status]);

  const parsed = useMemo(() => (text.trim() ? parseBulkOrder(text) : null), [text]);
  const retiredKeys = useMemo(() => new Set(retired.map((sku) => sku.toLowerCase())), [retired]);

  // Resolution lives in the parser module so the preview and the server action
  // can never disagree about what "MT2" or "Retatrutide 30mg" means.
  const lines = useMemo(
    () =>
      parsed
        ? resolveItems(parsed.items, catalogue).map((row) => ({
            ...row,
            near: row.product ? [] : suggestProducts(row.sku, catalogue),
          }))
        : [],
    [parsed, catalogue],
  );

  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  const qty = lines.reduce((sum, l) => sum + l.qty, 0);
  const unknown = lines.filter((l) => !l.product);
  // A line the store cannot fulfil is as blocking as an unknown SKU: the order
  // would either be refused or arrive short.
  const stockProblems = lines.filter((l) => l.product && (l.product.stock <= 0 || l.qty > l.product.stock));
  const shipping = subtotal > 0 && subtotal < freight.freeAt ? freight.fee : 0;
  const total = subtotal + shipping;
  const ready = Boolean(parsed?.ok) && unknown.length === 0 && stockProblems.length === 0;
  const inputLines = text.trim() ? text.trim().split('\n').filter(Boolean).length : 0;

  const insertAddress = (id: string) => {
    const a = addressBook.find((x) => String(x.id) === id);
    if (!a) return;
    const block = addressBlock(a);
    const cut = text.toUpperCase().lastIndexOf('\nORDER');
    const tail = cut >= 0 ? text.slice(cut) : '\n\nOrder\n';
    setText(`${block}${tail.startsWith('\n') ? '' : '\n'}${tail}`);
  };

  /** Insert `<SKU> x 1` on its own line at the caret, then leave the caret there. */
  const insertProduct = (product: Catalogue) => {
    const el = paste.current;
    const at = el?.selectionStart ?? text.length;
    const before = text.slice(0, at);
    const after = text.slice(at);
    const lead = before && !before.endsWith('\n') ? '\n' : '';
    const snippet = `${lead}${product.sku} x 1\n`;
    setText(before + snippet + after);
    setPaletteOpen(false);
    requestAnimationFrame(() => {
      const pos = (before + snippet).length;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        // Signing out in another tab (or a 30-day cookie expiring) must not turn
        // into an angry error page: park the paste and go to the door.
        if (!sessionAlive()) {
          e.preventDefault();
          rememberDraft(DRAFT_KEY, text);
          goToLogin('/orders/new');
        }
      }}
      className="overflow-hidden rounded-lg border border-base-300 bg-base-100"
    >
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-base-300 bg-base-200 px-3 py-2.5 sm:px-4">
        <span className="hidden text-[10px] uppercase tracking-widest text-front-300 lg:block">ordering as</span>
        {account ? (
          <span className="flex h-8 items-center gap-1.5 rounded-md border border-base-300 bg-base-100 px-2.5 text-[12px] text-front-200">
            <IconUserCircle size={14} className="text-front-300" />
            <span className="text-front-100">{account.label}</span>
            <span className="hidden text-[11px] text-front-300 sm:inline">{account.emailMasked}</span>
          </span>
        ) : (
          <a
            href="/settings"
            className="flex h-8 items-center gap-1.5 rounded-md border border-warning/40 bg-warning-bg px-2.5 text-[12px] text-warning hover:border-warning"
          >
            <IconUserCircle size={14} /> Connect a store account →
          </a>
        )}

        <span className="hidden text-[10px] uppercase tracking-widest text-front-300 lg:block">insert</span>
        <Dropdown
          ariaLabel="Insert a saved address"
          value=""
          onChange={insertAddress}
          placeholder="Saved address…"
          icon={<IconMapPin size={14} />}
          width="w-[280px]"
          options={addressBook.map((a) => ({
            value: String(a.id),
            label: a.label ?? a.name,
            hint: `${a.name} · ${a.city}${a.postalCode ? ` ${a.postalCode}` : ''}`,
          }))}
        />

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label="Add a product from the catalogue"
          className="flex h-8 items-center gap-1.5 rounded-md border border-base-300 bg-base-100 px-2.5 text-[12px] text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
        >
          <IconPlus size={14} />
          <span className="hidden sm:inline">Add item</span>
        </button>

        <span className="ml-auto hidden text-[11px] text-front-300 sm:block">{parsed?.address.country ?? ''}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1fr)]">
        {/* 01 intake */}
        <section className="flex flex-col border-b border-base-300 lg:border-b-0 lg:border-r">
          <header className="flex items-baseline justify-between border-b border-base-300 px-4 py-2">
            <div className="flex items-baseline gap-2.5">
              <span className="text-[10px] text-primary-500">01</span>
              <h2 className="micro text-front-200">Intake</h2>
              <ParserRules />
            </div>
            <span className="flex items-center gap-2.5">
              <kbd className="hidden rounded-sm border border-base-300 px-1 py-0.5 text-[9px] text-front-300 sm:inline">
                ctrl /
              </kbd>
              {restored && text ? <span className="text-[10px] text-primary-500">draft</span> : null}
              <span className="tabular text-[10px] text-front-300">{inputLines} in</span>
            </span>
          </header>

          <textarea
            ref={paste}
            name="paste"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && (e.key === '/' || e.code === 'Slash')) {
                e.preventDefault();
                setPaletteOpen(true);
              }
            }}
            placeholder={exampleText}
            spellCheck={false}
            aria-label="Paste the address block and order list"
            className="min-h-80 flex-1 resize-y border-0 bg-transparent px-4 py-4 text-[13px] leading-[1.75] text-front-100 outline-none transition-colors placeholder:text-front-300/60 focus:bg-base-200/40"
          />
        </section>

        {/* 02 ledger */}
        <section className="flex flex-col bg-base-200">
          <header className="flex items-baseline justify-between border-b border-base-300 px-4 py-2">
            <div className="flex items-baseline gap-2.5">
              <span className="text-[10px] text-primary-500">02</span>
              <h2 className="micro text-front-200">Ledger</h2>
            </div>
            <span className={`micro transition-colors ${parsed ? (ready ? 'text-success' : 'text-warning') : ''}`}>
              {!parsed ? 'waiting' : ready ? 'priced' : 'check'}
            </span>
          </header>

          <div className="border-b border-base-300 px-4 py-2.5">
            {parsed?.address.name ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] leading-5">
                <div className="col-span-2 flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <dt className="micro">Recipient</dt>
                    <dd className="truncate text-front-100">{parsed.address.name}</dd>
                  </div>
                  <div className="shrink-0 text-right">
                    <dt className="micro">Phone</dt>
                    <dd className={`tabular ${parsed.address.phone ? 'text-front-200' : 'text-warning'}`}>
                      {parsed.address.phone || 'missing'}
                    </dd>
                  </div>
                </div>
                <div className="col-span-2">
                  <dt className="micro">Street</dt>
                  <dd className="truncate text-front-200">
                    {parsed.address.street}
                    {parsed.address.apt ? ` · ${parsed.address.apt}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="micro">City / state / ZIP</dt>
                  <dd className="truncate text-front-200">
                    {parsed.address.city}
                    {parsed.address.region ? `, ${parsed.address.region}` : ''} {parsed.address.postalCode}
                  </dd>
                </div>
                <div>
                  <dt className="micro">Country</dt>
                  <dd className="truncate text-front-200">{parsed.address.country || '—'}</dd>
                </div>
              </dl>
            ) : (
              <span className="text-[12px] text-front-300">No address parsed</span>
            )}
          </div>

          <div className="flex-1 overflow-x-auto">
            {lines.length ? (
              <table className="w-full min-w-105 text-[12px]">
                <thead>
                  <tr className="border-b border-base-300 text-left">
                    <th className="px-4 py-1.5 font-normal">
                      <span className="micro">SKU</span>
                    </th>
                    <th className="px-2 py-1.5 font-normal">
                      <span className="micro">Item</span>
                    </th>
                    <th className="px-2 py-1.5 text-right font-normal">
                      <span className="micro">Qty</span>
                    </th>
                    <th className="px-4 py-1.5 text-right font-normal">
                      <span className="micro">Amount</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr
                      key={l.product ? `p${l.product.id}` : l.sku}
                      className={`border-b border-base-300/60 transition-colors hover:bg-base-100/40 ${
                        l.product ? '' : 'bg-danger-bg'
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-1.5">
                        <span className={`tabular ${l.product ? 'text-primary-500' : 'text-danger'}`}>
                          {l.product ? l.product.sku : l.sku}
                        </span>
                      </td>
                      <td className={`px-2 py-1.5 ${l.product ? 'text-front-100' : 'text-danger'}`}>
                        {l.product ? (
                          l.product.name
                        ) : (
                          <>
                            {retiredKeys.has(l.sku.toLowerCase()) ? (
                              <>
                                no longer sold
                                <span className="ml-1.5 text-front-300">— take it out of the paste</span>
                              </>
                            ) : (
                              <>
                                no match
                                {l.near.length ? (
                                  <span className="ml-1.5 text-front-300">— did you mean {l.near.join(' / ')}?</span>
                                ) : null}
                              </>
                            )}
                          </>
                        )}
                        {l.product && l.product.stock <= 0 ? (
                          <span className="ml-2 micro text-danger">out of stock — remove it</span>
                        ) : null}
                        {l.product && l.product.stock > 0 && l.qty > l.product.stock ? (
                          <span className="ml-2 micro text-danger">only {l.product.stock} in stock</span>
                        ) : null}
                      </td>
                      <td className="tabular px-2 py-1.5 text-right text-front-200">{l.qty}</td>
                      <td className="tabular px-4 py-1.5 text-right text-front-100">
                        {l.product ? money(l.lineTotal) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex h-full min-h-55 items-center justify-center">
                <p className="text-[12px] text-front-300">Nothing parsed yet.</p>
              </div>
            )}

            {stockProblems.length ? (
              <ul className="animate-[fade-in_160ms_ease-out] space-y-0.5 border-t border-base-300 bg-danger/4 px-4 py-2.5 text-[11px] text-danger">
                {stockProblems.map((l) => (
                  <li key={`stock-${l.sku}`}>
                    {l.sku}: {l.product && l.product.stock <= 0 ? 'out of stock' : `only ${l.product?.stock} in stock`}{' '}
                    — remove the line or lower the quantity.
                  </li>
                ))}
              </ul>
            ) : null}

            {parsed?.warnings.length ? (
              <ul className="animate-[fade-in_160ms_ease-out] space-y-0.5 border-t border-base-300 px-4 py-2.5 text-[11px] text-warning">
                {parsed.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>
      </div>

      {/* commit rail */}
      <div className="border-t border-base-300 bg-base-200">
        {state.status !== 'idle' ? (
          <div
            className={`flex animate-[fade-in_180ms_ease-out] flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-base-300 px-4 py-2 text-[11px] ${
              state.status === 'error' ? 'text-danger' : state.status === 'quoted' ? 'text-warning' : 'text-success'
            }`}
          >
            <span className="micro">
              {state.status === 'error' ? 'rejected' : state.status === 'quoted' ? 'quoted' : 'placed'}
            </span>
            {state.orderNo ? <span className="tabular text-front-100">{state.orderNo}</span> : null}
            <span className={state.status === 'error' ? 'text-danger' : 'text-front-200'}>{state.message}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-end justify-between gap-3 px-3 py-3 sm:px-4">
          <dl className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div>
              <dt className="micro">Lines</dt>
              <dd className="tabular mt-1 text-[13px] text-front-100">
                {lines.length}
                <span className="text-front-300"> lines · {qty} units</span>
              </dd>
            </div>
            <div>
              <dt className="micro">Subtotal</dt>
              <dd className="tabular mt-1 text-[13px] text-front-100">{subtotal > 0 ? money(subtotal) : '—'}</dd>
            </div>
            <div>
              <dt className="micro">Freight</dt>
              <dd
                className={`tabular mt-1 text-[13px] ${shipping === 0 && subtotal > 0 ? 'text-success' : 'text-front-100'}`}
              >
                {subtotal > 0 ? money(shipping) : '—'}
              </dd>
            </div>
            <div className="border-l border-base-300 pl-6">
              <dt className="micro">Total</dt>
              <dd className="tabular mt-1 text-[26px] leading-none text-front-100 transition-colors">
                {subtotal > 0 ? money(total) : '—'}
              </dd>
            </div>
          </dl>

          <div className="flex flex-1 items-center justify-end gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setText('')}
                  disabled={!text}
                  aria-label="Clear the paste area"
                  className="grid size-9 place-items-center rounded-md border border-base-300 text-front-300 transition-colors hover:border-danger/50 hover:text-danger disabled:opacity-40"
                >
                  <IconEraser size={16} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top">Clear</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setText(exampleText)}
                  className="flex items-center gap-2 rounded-md border border-base-300 px-3 py-2 text-[11px] uppercase tracking-[0.09em] text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
                >
                  <IconBulb size={14} /> <span className="hidden sm:inline">Example</span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="top">Load the example paste from Settings</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="submit"
                  disabled={pending || !ready}
                  className="flex items-center gap-2 rounded-md border border-primary-500 bg-primary-500 px-4 py-2 text-[11px] uppercase tracking-[0.09em] text-primary-foreground transition-all hover:border-primary-600 hover:bg-primary-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:border-base-300 disabled:bg-base-300 disabled:text-front-300"
                >
                  <IconSend size={14} />
                  {pending ? (
                    <>
                      <Spinner /> working
                    </>
                  ) : ordersEnabled ? (
                    'Place order'
                  ) : (
                    'Quote only'
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-60">
                {ordersEnabled
                  ? 'Creates the address, fills the cart and places the order on the store.'
                  : 'Ordering is off (ALLOW_ORDERS=false) — this prices the order against the live store without placing it.'}
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>

      <ProductPalette
        open={paletteOpen}
        catalogue={catalogue}
        onClose={() => setPaletteOpen(false)}
        onPick={insertProduct}
      />
    </form>
  );
}
