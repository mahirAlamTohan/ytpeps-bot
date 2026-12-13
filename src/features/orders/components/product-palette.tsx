'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { IconSearch, IconPackage, IconX } from '@tabler/icons-react';

type Product = { id: number; sku: string; name: string; price: number; stock: number };

/**
 * Command-palette style product picker, opened with Ctrl+/ (or Cmd+/) from the
 * paste area, or the "Add item" button. Typing filters the local catalogue by
 * SKU and by name; Enter inserts `<SKU> x 1` at the caret.
 */
export function ProductPalette({
  open,
  catalogue,
  onClose,
  onPick,
}: {
  open: boolean;
  catalogue: Product[];
  onClose: () => void;
  onPick: (product: Product) => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    // Sold-out products are not offered: selecting one could only produce an
    // order the store will refuse.
    const sellable = catalogue.filter((p) => p.stock > 0);
    const pool = needle
      ? sellable.filter((p) => p.sku.toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle))
      : sellable;
    const rank = (p: Product) =>
      p.sku.toLowerCase().startsWith(needle) ? 0 : p.name.toLowerCase().startsWith(needle) ? 1 : 2;
    return [...pool].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, 10);
  }, [query, catalogue]);

  const soldOut = useMemo(() => catalogue.filter((p) => p.stock <= 0).length, [catalogue]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const id = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => setActive(0), [query]);

  // Escape must work even when focus is on a list row, and the caret belongs
  // back in the paste area after closing.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const pick = (product: Product | undefined) => {
    if (product) onPick(product);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close the catalogue"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/55 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Catalogue picker"
        className="relative w-full max-w-[540px] animate-[pop-in_140ms_ease-out] overflow-hidden rounded-lg border border-base-300 bg-base-100 shadow-2xl shadow-black/40"
      >
        <div className="flex items-center gap-2 border-b border-base-300 px-3 py-2.5">
          <IconSearch size={15} className="text-front-300" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                pick(results[active]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Search SKU or product name…"
            aria-label="Search the catalogue"
            className="flex-1 bg-transparent text-[13px] text-front-100 outline-none placeholder:text-front-300"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-6 place-items-center rounded-sm text-front-300 transition-colors hover:bg-base-300 hover:text-front-100"
          >
            <IconX size={14} />
          </button>
        </div>

        <ul className="max-h-[320px] overflow-y-auto p-1" role="listbox" aria-label="Products">
          {results.length === 0 ? (
            <li className="px-3 py-6 text-center text-[12px] text-front-300">
              Nothing matches “{query}”. Try a SKU like RT30.
            </li>
          ) : (
            results.map((p, i) => (
              <li key={p.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(p)}
                  className={`flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left text-[12px] transition-colors ${
                    i === active ? 'bg-base-300/70' : ''
                  }`}
                >
                  <IconPackage size={14} className="shrink-0 text-front-300" />
                  <span className="tabular w-[64px] shrink-0 text-primary-500">{p.sku}</span>
                  <span className="min-w-0 flex-1 truncate text-front-100">{p.name}</span>
                  <span className="tabular shrink-0 text-front-300">${p.price.toFixed(2)}</span>
                  <span
                    className={`tabular w-[54px] shrink-0 text-right text-[10px] ${p.stock > 0 ? 'text-front-300' : 'text-danger'}`}
                  >
                    {p.stock > 0 ? `${p.stock} in` : 'out'}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>

        <div className="flex items-center gap-3 border-t border-base-300 px-3 py-1.5 text-[10px] text-front-300">
          <span>↑ ↓ move</span>
          <span>↵ insert as “SKU x 1”</span>
          <span>esc close</span>
          <span className="ml-auto tabular">
            {catalogue.length - soldOut} SKU{soldOut > 0 ? ` · ${soldOut} sold out` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}
