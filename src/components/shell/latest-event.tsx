'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { IconArrowRight, IconBell, IconX } from '@tabler/icons-react';
import { timeAgo } from '@/lib/format';
import { markReadAction } from '@/features/notifications/server/actions';
import { ACCENT_LEFT, BADGE, TEXT, toneForKind } from '@/lib/tones';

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

/**
 * The unread banner on the dashboard: the newest event shows at the top until
 * it has been read. Nothing is remembered in the browser — the server is the
 * only state, so the banner cannot disagree with the bell. A read event simply
 * never renders here; the full stream lives on /notifications.
 */
export function LatestEvent({ event }: { event: Event }) {
  const [hidden, setHidden] = useState(false);
  const [, startTransition] = useTransition();

  if (!event || event.readAt || hidden) return null;
  const tone = toneForKind(event.kind, event.level);

  const dismiss = () => {
    setHidden(true);
    const fd = new FormData();
    fd.set('id', String(event.id));
    startTransition(() => {
      void markReadAction(fd);
    });
  };

  return (
    <div
      className={`mb-4 flex animate-[fade-in_160ms_ease-out] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-base-300 border-l-2 bg-base-200 px-3 py-2 ${ACCENT_LEFT[tone]}`}
      role="status"
    >
      <IconBell size={13} className={`shrink-0 ${TEXT[tone]}`} />
      <span className={`rounded-sm border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${BADGE[tone]}`}>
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
        aria-label="Mark read"
        title="Mark read"
        className="grid size-5 shrink-0 place-items-center rounded-sm text-front-300 transition-colors hover:bg-base-300 hover:text-front-100"
      >
        <IconX size={12} />
      </button>
    </div>
  );
}
