'use client';

import { useEffect, useState } from 'react';

/**
 * A clock that is only real after mount.
 *
 * Returns 0 during SSR and on the first client render, so anything derived from
 * it (relative timestamps) renders the same HTML on both sides and React has
 * nothing to reconcile. Callers render a stable fallback while `now === 0`.
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return now;
}
