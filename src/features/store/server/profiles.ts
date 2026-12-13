import { db } from '@/lib/db';
import { profiles } from '@/lib/db/schema';
import { decryptSecret, encryptSecret, maskEmail } from '@/lib/crypto';
import { eq, isNull } from 'drizzle-orm';

/**
 * One store account, ever. The desk logs in as the seller, so a list of
 * profiles only ever meant "which of my accounts" — a question nobody asked.
 * Deleting is a soft delete: the row stays so past orders keep their author,
 * but it is invisible, unselectable and its sealed password is wiped.
 */
export type ProfileView = {
  id: number;
  label: string;
  emailMasked: string;
  createdAt: string;
  lastUsedAt: string | null;
};

const now = () => new Date().toISOString();

export function activeProfile() {
  return db.select().from(profiles).where(isNull(profiles.deletedAt)).get() ?? null;
}

export function profileView(): ProfileView | null {
  const row = activeProfile();
  if (!row) return null;
  return {
    id: row.id,
    label: row.label,
    emailMasked: maskEmail(row.email),
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}

/** Only for the order path — never render this. */
export function credentialsFor(id: number): { email: string; password: string } | null {
  const row = db.select().from(profiles).where(eq(profiles.id, id)).get();
  if (!row || row.deletedAt) return null;
  try {
    return { email: row.email, password: decryptSecret(row.passwordEnc) };
  } catch {
    // CREDENTIALS_KEY missing, changed, or the row was sealed elsewhere. Say so
    // in words an operator can act on instead of leaking a crypto error.
    throw new Error(
      'The saved store password cannot be decrypted. CREDENTIALS_KEY is missing or different from the value used when it was saved — set it, then reconnect the store account.',
    );
  }
}

/** One at a time: an active account means this refuses rather than duplicating. */
export function createProfile(input: { label: string; email: string; password: string }): number | null {
  if (activeProfile()) return null;
  const ts = now();
  const created = db
    .insert(profiles)
    .values({
      label: input.label.trim() || input.email.split('@')[0],
      email: input.email.trim(),
      passwordEnc: encryptSecret(input.password),
      isDefault: true,
      createdAt: ts,
      updatedAt: ts,
    })
    .returning({ id: profiles.id })
    .get();
  return created.id;
}

/** Soft delete — the row and every order that points at it survive. */
export function deleteProfile(id: number): void {
  db.update(profiles)
    .set({ deletedAt: now(), isDefault: false, passwordEnc: '', updatedAt: now() })
    .where(eq(profiles.id, id))
    .run();
}

export function markUsed(id: number): void {
  db.update(profiles).set({ lastUsedAt: now() }).where(eq(profiles.id, id)).run();
}
