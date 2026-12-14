'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/**
 * Keeps the bell, the notifications list and the dashboard live without a
 * manual reload: polls a tiny endpoint and asks Next to re-render the server
 * components only when the unread count or the newest id actually changes.
 */
export function LiveRefresh({
  latestId,
  unread,
  intervalMs = 4000,
}: {
  latestId: number;
  unread: number;
  intervalMs?: number;
}) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === '/login') return;
    let seenId = latestId;
    let seenUnread = unread;
    let inflight = false;

    const tick = async () => {
      if (inflight || document.visibilityState !== 'visible') return;
      inflight = true;
      try {
        const res = await fetch('/api/notifications', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { unread?: number; latestId?: number };
          if (
            typeof data.latestId === 'number' &&
            typeof data.unread === 'number' &&
            (data.latestId !== seenId || data.unread !== seenUnread)
          ) {
            seenId = data.latestId;
            seenUnread = data.unread;
            router.refresh();
          }
        }
      } catch {
        // offline or mid-reload — the next tick tries again
      } finally {
        inflight = false;
      }
    };

    const timer = window.setInterval(() => void tick(), intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [latestId, unread, intervalMs, pathname, router]);

  return null;
}
