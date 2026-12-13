import { db } from '@/lib/db';
import { settings } from '@/lib/db/schema';
import { DEFAULTS } from '@/features/settings/schema';

/**
 * Operator-editable configuration, stored in SQLite and edited from /settings
 * (schedules are on the same page, below the form).
 *
 * Only boot-time runtime switches stay in the environment:
 *   ALLOW_ORDERS, DATABASE_URL, SYNC_SECRET, CREDENTIALS_KEY, APP_PASSWORD
 * Store passwords are the one encrypted thing, and they live in `profiles`.
 */

function readAll(): Map<string, string> {
  return new Map(
    db
      .select()
      .from(settings)
      .all()
      .map((r) => [r.key, r.value]),
  );
}

/** Runtime value — the stored row, else the default. */
export function getSetting(key: string): string {
  const stored = readAll().get(key);
  if (stored !== undefined && stored !== '') return stored;
  return DEFAULTS[key] ?? '';
}

/** For the /settings form: every known key with its current value. */
export function getSettingsForUi(): Record<string, string> {
  const rows = readAll();
  const out: Record<string, string> = {};
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    out[key] = rows.get(key) ?? fallback;
  }
  return out;
}

export function setSetting(key: string, value: string): void {
  const updatedAt = new Date().toISOString();
  db.insert(settings)
    .values({ key, value, updatedAt })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt } })
    .run();
}

/** Only keys in DEFAULTS are written; the rest of the FormData is noise. */
export function saveSettings(entries: Record<string, string>): void {
  for (const [key, raw] of Object.entries(entries)) {
    if (!(key in DEFAULTS)) continue;
    setSetting(key, (raw ?? '').trim());
  }
}

/** Timestamp of the most recent write — "last saved" on /settings. */
export function lastSavedAt(): string | null {
  const times = db
    .select({ updatedAt: settings.updatedAt })
    .from(settings)
    .all()
    .map((r) => r.updatedAt)
    .filter((t): t is string => Boolean(t));
  return times.length ? times.reduce((max, t) => (t > max ? t : max)) : null;
}

export function freightRules(): { fee: number; freeAt: number } {
  const fee = Number(getSetting('order.freightFee'));
  const freeAt = Number(getSetting('order.freeShippingAt'));
  return {
    fee: Number.isFinite(fee) ? fee : 85,
    freeAt: Number.isFinite(freeAt) ? freeAt : 600.01,
  };
}
