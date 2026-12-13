/**
 * Central, typed view of everything the app reads from the environment.
 *
 * Nothing else in the codebase touches `process.env` directly: a boot switch that
 * is misspelled or missing should fail here, once, with a readable message, and
 * not surface later as `undefined` inside a sync.
 */

const isProduction = process.env.NODE_ENV === 'production';

function bool(raw: string | undefined): boolean {
  return raw === 'true';
}

function str(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  return value;
}

export const env = {
  isProduction,
  isDevelopment: !isProduction,

  /** Where the SQLite file lives. Dev and production are deliberately different files. */
  databaseUrl: str(process.env.DATABASE_URL) ?? (isProduction ? './data/app.db' : './data/dev.db'),

  /** The desk password. Unset in production is a misconfiguration, not an open door. */
  appPassword: str(process.env.APP_PASSWORD),

  /** Extra key material for the session cookie signature. */
  authSecret: str(process.env.AUTH_SECRET),

  /** Exactly `true` enables placing orders; everything else is quote-only. */
  ordersEnabled: bool(process.env.ALLOW_ORDERS),

  /** Shared secret for POST /api/cron. Unset means the endpoint refuses everything. */
  syncSecret: str(process.env.SYNC_SECRET),

  /** Key for AES-256-GCM sealing of the store password. */
  credentialsKey: str(process.env.CREDENTIALS_KEY),

  /** Port the app listens on; cron.sh reads the same value from .env. */
  port: Number(process.env.PORT ?? 3000),
} as const;

/** Production without a password or a credentials key cannot run correctly. */
export function bootWarnings(): string[] {
  const warnings: string[] = [];
  if (env.isProduction && !env.appPassword) warnings.push('APP_PASSWORD is not set — the desk will answer 503.');
  if (env.isProduction && !env.credentialsKey) warnings.push('CREDENTIALS_KEY is not set — store logins cannot be opened.');
  if (!env.syncSecret) warnings.push('SYNC_SECRET is not set — /api/cron refuses every request.');
  return warnings;
}
