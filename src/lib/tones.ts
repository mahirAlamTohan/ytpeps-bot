/**
 * One source of truth for colour meaning. Imported by server pages and client
 * components alike, so a "new order" cannot be blue on one screen and green on
 * another.
 *
 *   tracking  → blue    (a number appeared; nothing needs doing)
 *   order     → green   (good news: an order landed)
 *   rejected  → red     (the store cancelled something — money is at stake)
 *   sync      → red     (the mirror is stale)
 *   status    → neutral (informational move: packed, shipped…)
 *   system    → neutral
 */

export type ToneKey = 'danger' | 'success' | 'info' | 'warning' | 'neutral';

const KIND_TONE: Record<string, ToneKey> = {
  tracking: 'info',
  order: 'success',
  rejected: 'danger',
  sync: 'danger',
  status: 'neutral',
  system: 'neutral',
  // activity-log kinds
  order_failed: 'danger',
  config: 'neutral',
  profile: 'neutral',
  address: 'neutral',
  auth: 'warning',
};

/** Kind wins over level; level is only a fallback for unknown kinds. */
export function toneForKind(kind: string, level?: string | null): ToneKey {
  const byKind = KIND_TONE[kind];
  if (byKind) return byKind;
  if (level === 'danger' || level === 'success' || level === 'warning' || level === 'info') return level;
  return 'neutral';
}

/** Activity rows are coloured by severity, not by what they are about: a
 *  successful sync must not look like a failed one. */
export function toneForLevel(level?: string | null): ToneKey {
  if (level === 'danger' || level === 'success' || level === 'warning') return level;
  // "info" is the desk's ordinary case — it reads as plain text, not as blue.
  return 'neutral';
}

/** Bordered chip — notifications, events, log levels. */
export const BADGE: Record<ToneKey, string> = {
  danger: 'border-danger/40 text-danger',
  success: 'border-success/40 text-success',
  warning: 'border-warning/40 text-warning',
  info: 'border-primary-500/40 text-primary-500',
  neutral: 'border-base-300 text-front-200',
};

/** Text only — list titles, inline emphasis. */
export const TEXT: Record<ToneKey, string> = {
  danger: 'text-danger',
  success: 'text-success',
  warning: 'text-warning',
  info: 'text-primary-500',
  neutral: 'text-front-100',
};

/** Left rule on the dashboard's latest-event strip. */
export const ACCENT_LEFT: Record<ToneKey, string> = {
  danger: 'border-l-danger',
  success: 'border-l-success',
  warning: 'border-l-warning',
  info: 'border-l-primary-500',
  neutral: 'border-l-base-300',
};
