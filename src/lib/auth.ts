/**
 * Single-operator gate for the whole desk.
 *
 * One password (APP_PASSWORD) → an HttpOnly cookie holding a timestamp signed
 * with AUTH_SECRET. No user table, no sessions table: this is a one-person app
 * behind a tunnel, and the only thing that matters is that a stranger with the
 * URL cannot read addresses or place orders.
 *
 * Uses Web Crypto so the same code runs in `proxy.ts` and in Server Actions.
 */

export const SESSION_COOKIE = 'pj_session';
/** Non-secret, readable twin of the session — lets the client notice expiry. */
export const MARKER_COOKIE = 'pj_auth';
const SESSION_DAYS = 30;

function secret(): string {
  // AUTH_SECRET is preferred; APP_PASSWORD is an acceptable fallback so a single
  // env var is enough to bring the gate up. Rotating either signs everyone out.
  const dedicated = process.env.AUTH_SECRET;
  if (dedicated) return dedicated;
  return process.env.APP_PASSWORD ?? '';
}

/** False in local dev with no password set — the app stays open there on purpose. */
export function authConfigured(): boolean {
  return Boolean(process.env.APP_PASSWORD);
}

/** Production without a password is a misconfiguration, not an open door. */
export function authRequired(): boolean {
  return authConfigured() || process.env.NODE_ENV === 'production';
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sign(payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret()), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return toBase64Url(new Uint8Array(mac));
}

function equal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** `"<issuedAtMs>.<hmac>"`, valid for SESSION_DAYS. */
export async function issueSession(): Promise<{ name: string; value: string; maxAge: number }> {
  const issuedAt = Date.now();
  const value = `${issuedAt}.${await sign(String(issuedAt))}`;
  return { name: SESSION_COOKIE, value, maxAge: SESSION_DAYS * 24 * 60 * 60 };
}

export async function verifySession(token: string | undefined | null): Promise<boolean> {
  if (!token || !secret()) return false;
  const [issuedRaw, mac] = token.split('.');
  if (!issuedRaw || !mac) return false;
  const issuedAt = Number(issuedRaw);
  if (!Number.isFinite(issuedAt)) return false;
  if (Date.now() - issuedAt > SESSION_DAYS * 24 * 60 * 60 * 1000) return false;
  return equal(mac, await sign(issuedRaw));
}

/** Constant-time-ish password check — both sides are HMAC'd before comparing. */
export async function passwordMatches(input: string): Promise<boolean> {
  const expected = process.env.APP_PASSWORD;

  if (!expected) return false;
  return equal(await sign(input), await sign(expected));
}
