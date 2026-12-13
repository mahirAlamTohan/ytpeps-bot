'use server';

import { revalidatePath } from 'next/cache';
import { markAllRead, markRead } from '@/features/notifications/server/notifications';

/** "Mark all read" on the dashboard events panel, /notifications and the bell. */
export async function markAllReadAction(): Promise<void> {
  markAllRead();
  revalidatePath('/', 'layout'); // the bell lives in the root layout
  revalidatePath('/logs');
  revalidatePath('/notifications');
}

/** One row on /notifications. */
export async function markReadAction(formData: FormData): Promise<void> {
  const raw = formData.get('id');
  const id = typeof raw === 'string' ? Number(raw) : Number.NaN;
  if (!Number.isInteger(id)) return;
  markRead(id);
  revalidatePath('/notifications');
  revalidatePath('/', 'layout');
}
