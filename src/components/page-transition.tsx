'use client';

import { usePathname } from 'next/navigation';

/**
 * Re-mounts the page body on every route change so the enter animation plays.
 * `main` is keyed by pathname — no layout thrash, just a 240 ms rise.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="page-in flex flex-1 flex-col">
      {children}
    </div>
  );
}
