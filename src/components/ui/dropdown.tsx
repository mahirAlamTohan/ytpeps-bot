'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export type DropdownOption = {
  value: string;
  label: string;
  hint?: string;
  icon?: React.ReactNode;
};

type Props = {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
  icon?: React.ReactNode;
  align?: 'left' | 'right';
  width?: string;
  disabled?: boolean;
};

/**
 * Small accessible listbox: click to open, arrows/Escape/Enter, click-outside to
 * close. Built instead of a native <select> because the native popup cannot be
 * styled and looked wrong against the panels.
 */
export function Dropdown({
  value,
  options,
  onChange,
  placeholder = 'Select…',
  ariaLabel,
  icon,
  align = 'left',
  width = 'w-[260px]',
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (v: string) => {
    onChange(v);
    setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => {
          setOpen((o) => !o);
          setActive(
            Math.max(
              0,
              options.findIndex((o) => o.value === value),
            ),
          );
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`flex h-8 items-center gap-2 rounded-md border border-base-300 bg-base-100 px-2.5 text-[12px] text-front-100 transition-colors hover:border-primary-400 focus-visible:border-primary-400 disabled:opacity-50 ${
          open ? 'border-primary-400' : ''
        }`}
      >
        {icon ? <span className="text-front-300">{icon}</span> : null}
        <span className={selected ? '' : 'text-front-300'}>{selected?.label ?? placeholder}</span>
        <ChevronDown
          size={13}
          className={`ml-1 text-front-300 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute z-[60] mt-1.5 ${width} ${align === 'right' ? 'right-0' : 'left-0'} overflow-hidden rounded-md border border-base-300 bg-base-200 p-1 shadow-lg shadow-black/20 animate-[pop-in_120ms_ease-out]`}
        >
          {options.length === 0 ? <p className="px-2 py-2 text-[12px] text-front-300">Nothing here yet.</p> : null}
          <ul className="max-h-[240px] overflow-y-auto">
            {options.map((o, i) => {
              const isSelected = o.value === value;
              return (
                <li key={o.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(o.value)}
                    className={`flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left text-[12px] transition-colors ${
                      i === active ? 'bg-base-300/70' : ''
                    } ${isSelected ? 'text-front-100' : 'text-front-200'}`}
                  >
                    {o.icon ? <span className="mt-0.5 text-front-300">{o.icon}</span> : null}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{o.label}</span>
                      {o.hint ? <span className="block truncate text-[10px] text-front-300">{o.hint}</span> : null}
                    </span>
                    {isSelected ? <Check size={12} className="mt-0.5 shrink-0 text-primary-500" /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
