import { db } from '@/lib/db';
import { profiles } from '@/lib/db/schema';
import { decryptSecret, encryptSecret, maskEmail } from '@/lib/crypto';
import { asc, eq, ne } from 'drizzle-orm';

export type ProfileView = {
  id: number;
  label: string;
  emailMasked: string;
  merchant: string | null;
  isDefault: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

const now = () => new Date().toISOString();

export function listProfiles(): ProfileView[] {
  return db
    .select()
    .from(profiles)
    .orderBy(asc(profiles.id))
    .all()
    .map((p) => ({
      id: p.id,
      label: p.label,
      emailMasked: maskEmail(p.email),
      merchant: p.merchant,
      isDefault: p.isDefault,
      createdAt: p.createdAt,
      lastUsedAt: p.lastUsedAt,
    }));
}

function profileCount(): number {
  return db.select().from(profiles).all().length;
}

/** Only for the order path — never render this. */
export function credentialsFor(id: number): { email: string; password: string } | null {
  const row = db.select().from(profiles).where(eq(profiles.id, id)).get();
  if (!row) return null;
  try {
    return { email: row.email, password: decryptSecret(row.passwordEnc) };
  } catch {
    // CREDENTIALS_KEY missing, changed, or the row was sealed elsewhere. Say so
    // in words an operator can act on instead of leaking a crypto error.
    throw new Error(
      'The saved store password cannot be decrypted. CREDENTIALS_KEY is missing or different from the value used when it was saved — set it, or re-save the password in Settings → Store profiles.',
    );
  }
}

export function createProfile(input: { label: string; email: string; password: string }): number {
  const ts = now();
  const first = profileCount() === 0;
  const created = db
    .insert(profiles)
    .values({
      label: input.label.trim() || input.email.split('@')[0],
      email: input.email.trim(),
      passwordEnc: encryptSecret(input.password),
      isDefault: first,
      createdAt: ts,
      updatedAt: ts,
    })
    .returning({ id: profiles.id })
    .get();
  return created.id;
}

export function updateProfile(id: number, input: { label: string; email: string; password?: string }): void {
  const patch: Record<string, unknown> = {
    label: input.label.trim(),
    email: input.email.trim(),
    updatedAt: now(),
  };
  if (input.password && input.password.length > 0) patch.passwordEnc = encryptSecret(input.password);
  db.update(profiles).set(patch).where(eq(profiles.id, id)).run();
}

export function deleteProfile(id: number): void {
  const row = db.select().from(profiles).where(eq(profiles.id, id)).get();
  db.delete(profiles).where(eq(profiles.id, id)).run();
  // keep one default alive
  if (row?.isDefault) {
    const next = db.select().from(profiles).orderBy(asc(profiles.id)).get();
    if (next) db.update(profiles).set({ isDefault: true }).where(eq(profiles.id, next.id)).run();
  }
}

export function setDefaultProfile(id: number): void {
  db.update(profiles).set({ isDefault: false }).where(ne(profiles.id, id)).run();
  db.update(profiles).set({ isDefault: true }).where(eq(profiles.id, id)).run();
}

export function markUsed(id: number): void {
  db.update(profiles).set({ lastUsedAt: now() }).where(eq(profiles.id, id)).run();
}

/** Best profile for a form that did not choose one. */
export function defaultProfileId(): number | null {
  const row =
    db
      .select()
      .from(profiles)
      .all()
      .find((p) => p.isDefault) ?? db.select().from(profiles).all()[0];
  return row?.id ?? null;
}
