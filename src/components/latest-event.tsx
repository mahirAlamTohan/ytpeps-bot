'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { IconArrowRight, IconBell, IconX } from '@tabler/icons-react';
import { timeAgo } from '@/lib/format';
import { markReadAction } from '@/app/actions';

type Event = {
  id: number;
  kind: string;
  level: string;
  title: string;
  detail: string | null;
  href: string | null;
  at: string;
  readAt: string | null;
} | null;

const KEY = 'pilljot.dismissed-event';

/** A left accent only — this reads as a note, not a second page header. */
const ACCENT: Record<string, string> = {
  danger: 'border-l-danger text-danger',
  success: 'border-l-success text-success',
  warning: 'border-l-warning text-warning',
  info: 'border-l-primary-500 text-primary-500',
};

/**
 * The single "latest event" strip on the dashboard. Closing it marks the event
 * read (so the bell agrees) and remembers the dismissal per event id — it stays
 * closed until something newer happens. Dashboard only.
 */
export function LatestEvent({ event }: { event: Event }) {
  const [hidden, setHidden] = useState(true);
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (!event) {
      setHidden(true);
      return;
    }
    let dismissed: number | null = null;
    try {
      dismissed = Number(localStorage.getItem(KEY));
    } catch {
      dismissed = null;
    }
    setHidden(dismissed === event.id);
  }, [event]);

  if (!event || hidden) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(KEY, String(event.id));
    } catch {
      /* private mode — nothing to remember */
    }
    // Closing counts as reading it, so the bell and this strip cannot disagree.
    if (!event.readAt) {
      const fd = new FormData();
      fd.set('id', String(event.id));
      startTransition(() => {
        void markReadAction(fd);
      });
    }
  };

  return (
    <div
      className={`mb-4 flex animate-[fade-in_160ms_ease-out] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-base-300 border-l-2 bg-base-200 px-3 py-2 ${
        ACCENT[event.level] ?? ACCENT.info
      }`}
      role="status"
    >
      <IconBell size={13} className="shrink-0 opacity-80" />
      <span className="rounded-sm border border-current/30 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]">
        {event.kind}
      </span>
      <span className="min-w-0 flex-1 text-[12px] text-front-100">
        {event.title}
        {event.detail ? <span className="ml-2 text-[11px] text-front-300">{event.detail}</span> : null}
      </span>
      <span className="tabular shrink-0 text-[11px] text-front-300">{timeAgo(event.at)}</span>
      <Link
        href={event.href ?? '/notifications'}
        className="flex shrink-0 items-center gap-1 text-[11px] text-front-200 underline-offset-2 hover:text-front-100 hover:underline"
      >
        details
        <IconArrowRight size={11} />
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss and mark read"
        title="Dismiss and mark read"
        className="grid size-5 shrink-0 place-items-center rounded-sm text-front-300 transition-colors hover:bg-base-300 hover:text-front-100"
      >
        <IconX size={12} />
      </button>
    </div>
  );
}
