'use client';

import { useEffect, useRef, useState } from 'react';

const SECTIONS = [
  { id: 'store', label: 'Store' },
  { id: 'order', label: 'Order desk' },
  { id: 'security', label: 'Security' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'intervals', label: 'Intervals' },
  { id: 'sync-runs', label: 'Sync runs' },
  { id: 'crontab', label: 'Crontab' },
  { id: 'account', label: 'Account' },
  { id: 'addresses', label: 'Addresses' },
] as const;

/**
 * Section nav for the settings page.
 *
 * Desktop: a sticky rail that highlights the section in view. Mobile: a sticky
 * horizontal strip of chips. Both only scroll to an anchor — the page stays one
 * document, so a half-filled form is never lost by navigating.
 */
export function SettingsNav() {
  const [active, setActive] = useState<string>(SECTIONS[0].id);
  // While a programmatic scroll is running the observer would immediately
  // highlight whatever happens to be on screen; hold the clicked item instead.
  const holdUntil = useRef(0);

  useEffect(() => {
    const elements = SECTIONS.map((s) => document.getElementById(s.id)).filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < holdUntil.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) setActive(visible[0].target.id);
      },
      { rootMargin: '-96px 0px -55% 0px', threshold: [0, 1] },
    );
    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    holdUntil.current = Date.now() + 900;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActive(id);
  };

  return (
    <nav aria-label="Settings sections">
      {/* mobile: chips under the sticky header */}
      <div className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-2 lg:hidden">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => jump(s.id)}
            aria-current={active === s.id ? 'true' : undefined}
            className={`shrink-0 rounded-md border px-2.5 py-1 text-[11px] transition-colors ${
              active === s.id
                ? 'border-primary-400 bg-primary-500/10 text-primary-500'
                : 'border-base-300 text-front-300 hover:text-front-100'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* desktop: sticky rail */}
      <ul className="sticky top-20 hidden space-y-0.5 lg:block">
        {SECTIONS.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => jump(s.id)}
              aria-current={active === s.id ? 'true' : undefined}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                active === s.id
                  ? 'bg-base-300/70 text-front-100'
                  : 'text-front-300 hover:bg-base-200 hover:text-front-200'
              }`}
            >
              <span
                className={`h-3 w-[2px] rounded-full ${active === s.id ? 'bg-primary-500' : 'bg-transparent'}`}
                aria-hidden
              />
              {s.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
