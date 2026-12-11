/** Shared formatting helpers — one definition, used by every page. */

export function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

/**
 * "just now", "7m", "3h", "2d" — compact, for list rows.
 *
 * Always pass `now` from a clock you control (see `useNow`). Reading
 * `Date.now()` inside a component that renders on both server and client gives
 * two different strings for the same row, which React reports as a hydration
 * mismatch.
 */
export function timeAgoAt(iso: string | null, nowMs: number): string {
  if (!iso) return 'never';
  const diff = nowMs - new Date(iso).getTime();
  if (Number.isNaN(diff)) return '—';
  if (diff < 45_000) return 'just now';
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

/** Server-side shortcut for places with no clock of their own. */
export function timeAgo(iso: string | null): string {
  return timeAgoAt(iso, Date.now());
}

/** "13:04:22" in the viewer's locale, 24-hour. */
export function clockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 19);
  return d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

/** "in 7m", "in 3h", "in 2d", "due now" — for scheduled jobs. */
export function dueInAt(iso: string, nowMs: number): string {
  const diff = new Date(iso).getTime() - nowMs;
  if (Number.isNaN(diff) || diff <= 0) return 'due now';
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours}h`;
  return `in ${Math.round(hours / 24)}d`;
}
