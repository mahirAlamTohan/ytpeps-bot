'use client';

import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';

/**
 * Client-side pager for a list already in memory (orders, logs, notifications).
 * The caller paginates the filtered rows; this only renders the controls.
 */
export function Pagination({
  page,
  pageSize,
  total,
  onChange,
  noun = 'rows',
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
  noun?: string;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pageCount);
  const from = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, total);

  const go = (next: number) => onChange(Math.min(Math.max(1, next), pageCount));

  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-base-300 px-3 py-2 text-[11px] text-front-300">
      <span className="tabular">
        {from}–{to} of {total} {noun}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={() => go(current - 1)}
          disabled={current <= 1}
          aria-label="Previous page"
          className="grid size-8 place-items-center rounded-md border border-base-300 text-front-200 transition-colors hover:border-primary-400 hover:text-front-100 disabled:opacity-40"
        >
          <IconChevronLeft size={13} />
        </button>
        <span className="tabular px-2 text-front-200">
          page {current} / {pageCount}
        </span>
        <button
          type="button"
          onClick={() => go(current + 1)}
          disabled={current >= pageCount}
          aria-label="Next page"
          className="grid size-8 place-items-center rounded-md border border-base-300 text-front-200 transition-colors hover:border-primary-400 hover:text-front-100 disabled:opacity-40"
        >
          <IconChevronRight size={13} />
        </button>
      </div>
    </div>
  );
}
