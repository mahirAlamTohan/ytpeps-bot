/**
 * Shared constants that more than one layer needs.
 *
 * Cookie names live here because the server sets them and the browser reads one
 * of them; duplicating the string in both places is how a session silently stops
 * being detected after a rename.
 */

export const SESSION_COOKIE = 'pj_session';
/** Non-secret, readable twin of the session — lets the client notice expiry. */
export const MARKER_COOKIE = 'pj_auth';

export const SESSION_DAYS = 30;

/** How many login attempts one address may make per minute. Overridable in Settings. */
export const LOGIN_PER_MINUTE_DEFAULT = 10;

/** Bounds for the order-placement lease. */
export const ORDER_LOCK = {
  staleMs: 120_000,
  waitMs: 30_000,
  refreshMs: 20_000,
} as const;

/** A placed order is remembered for this long so a retry cannot buy it twice. */
export const ORDER_IDEMPOTENCY_MS = 15 * 60_000;
