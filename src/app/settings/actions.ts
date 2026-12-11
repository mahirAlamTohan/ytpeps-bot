'use server';

import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { addresses, profiles } from '@/lib/db/schema';
import { createProfile, deleteProfile, setDefaultProfile, updateProfile } from '@/lib/profiles';
import { saveSettings } from '@/lib/settings';
import { DEFAULTS } from '@/lib/settings-schema';
import { logActivity } from '@/lib/activity';
import type { FormState } from './state';

// A "use server" module may only export async functions — the form state type
// and its initial value live in ./state.ts.

/** A value this long is a mistake or an attack, never a setting. */
const MAX_VALUE = 20_000;
const NUMERIC_KEYS = new Set(['order.freightFee', 'order.freeShippingAt']);

export async function saveConfig(_prev: FormState, fd: FormData): Promise<FormState> {
  const entries: Record<string, string> = {};
  for (const [key, value] of fd.entries()) {
    // Next.js appends $ACTION_* bookkeeping fields to every server-action FormData.
    if (typeof value !== 'string' || key.startsWith('$') || !Object.hasOwn(DEFAULTS, key)) continue;
    if (value.length > MAX_VALUE) {
      return { ok: false, message: `"${key}" is too long (${value.length} chars, max ${MAX_VALUE}).` };
    }
    if (NUMERIC_KEYS.has(key)) {
      const n = Number(value);
      if (value.trim() === '' || !Number.isFinite(n) || n < 0) {
        return { ok: false, message: `"${key}" must be a number of 0 or more.` };
      }
    }
    entries[key] = value;
  }
  try {
    saveSettings(entries);
    logActivity({
      kind: 'config',
      level: 'success',
      title: 'Configuration saved',
      detail: Object.keys(entries)
        .filter((k) => entries[k] !== '')
        .join(', '),
    });
    revalidatePath('/settings');
    revalidatePath('/orders/new');
    return { ok: true, message: 'Configuration saved.' };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Could not save configuration.' };
  }
}

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' ? v.trim() : '';
};
const num = (fd: FormData, key: string) => Number(fd.get(key) ?? 0) || 0;

/* ------------------------------- profiles ------------------------------- */

export async function saveProfile(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = num(fd, 'id');
  const label = str(fd, 'label');
  const typed = str(fd, 'email').toLowerCase();
  const password = str(fd, 'password');

  // Editing keeps whatever you leave blank — same rule as the password field.
  const existing = id ? db.select().from(profiles).where(eq(profiles.id, id)).get() : undefined;
  const email = typed !== '' ? typed : (existing?.email ?? '');
  if (!email.includes('@') || email.length < 5) return { ok: false, message: 'A valid store email is required.' };
  if (!id && password.length < 6) return { ok: false, message: 'Password must be at least 6 characters.' };

  try {
    if (id) {
      updateProfile(id, { label, email, password: password || undefined });
    } else {
      createProfile({ label, email, password });
    }
    revalidatePath('/settings');
    revalidatePath('/orders/new');
    logActivity({
      kind: 'profile',
      level: 'success',
      title: id ? 'Store profile updated' : 'Store profile added',
      detail: `${label || '(no label)'} · ${email.replace(/^(.).*(@.*)$/, '$1•••$2')}`,
      meta: { profileId: id || undefined },
    });
    return { ok: true, message: id ? 'Profile updated.' : 'Profile saved — password encrypted at rest.' };
  } catch (err) {
    logActivity({ kind: 'profile', level: 'danger', title: 'Profile save failed', detail: (err as Error).message });
    return { ok: false, message: err instanceof Error ? err.message : 'Could not save the profile.' };
  }
}

export async function removeProfile(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (id) deleteProfile(id);
  logActivity({ kind: 'profile', level: 'warning', title: 'Store profile deleted', meta: { profileId: id } });
  revalidatePath('/settings');
  revalidatePath('/orders/new');
}

export async function makeDefaultProfile(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (id) setDefaultProfile(id);
  logActivity({ kind: 'profile', title: 'Default store profile changed', meta: { profileId: id } });
  revalidatePath('/settings');
  revalidatePath('/orders/new');
}

/* ------------------------------- addresses ------------------------------ */

function readAddress(fd: FormData) {
  return {
    label: str(fd, 'label') || null,
    name: str(fd, 'name'),
    street: str(fd, 'street'),
    apt: str(fd, 'apt') || null,
    city: str(fd, 'city'),
    region: str(fd, 'region') || null,
    postalCode: str(fd, 'postalCode') || null,
    phone: str(fd, 'phone') || null,
  };
}

export async function saveAddress(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = num(fd, 'id');
  const values = readAddress(fd);
  if (!values.name || !values.street || !values.city) {
    return { ok: false, message: 'Name, street and city are required.' };
  }
  const makeDefault = fd.get('isDefault') === 'on';

  try {
    if (id) {
      db.update(addresses).set(values).where(eq(addresses.id, id)).run();
    } else {
      const first = db.select().from(addresses).all().length === 0;
      db.insert(addresses)
        .values({ ...values, isDefault: first, createdAt: new Date().toISOString() })
        .run();
    }
    if (makeDefault) {
      const target = id || db.select().from(addresses).orderBy(addresses.id).all().at(-1)?.id;
      if (target) {
        db.update(addresses).set({ isDefault: false }).run();
        db.update(addresses).set({ isDefault: true }).where(eq(addresses.id, target)).run();
      }
    }
    revalidatePath('/settings');
    revalidatePath('/orders/new');
    logActivity({
      kind: 'address',
      level: 'success',
      title: id ? 'Address updated' : 'Address added',
      detail: `${values.name} · ${values.street}, ${values.city} ${values.postalCode ?? ''}`.trim(),
      meta: { addressId: id || undefined },
    });
    return { ok: true, message: id ? 'Address updated.' : 'Address added.' };
  } catch (err) {
    logActivity({ kind: 'address', level: 'danger', title: 'Address save failed', detail: (err as Error).message });
    return { ok: false, message: err instanceof Error ? err.message : 'Could not save the address.' };
  }
}

export async function removeAddress(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (id) db.delete(addresses).where(eq(addresses.id, id)).run();
  logActivity({ kind: 'address', level: 'warning', title: 'Address deleted', meta: { addressId: id } });
  revalidatePath('/settings');
  revalidatePath('/orders/new');
}

export async function makeDefaultAddress(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (id) {
    db.update(addresses).set({ isDefault: false }).run();
    db.update(addresses).set({ isDefault: true }).where(eq(addresses.id, id)).run();
  }
  logActivity({ kind: 'address', title: 'Default address changed', meta: { addressId: id } });
  revalidatePath('/settings');
  revalidatePath('/orders/new');
}
