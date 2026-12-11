'use server';

import { revalidatePath } from 'next/cache';
import { markAllRead, markRead } from '@/lib/notifications';
import { runDueJobs, setJobEnabled } from '@/lib/cron';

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

/** "Run now" on /crons — force a single job past its interval. */
export async function runJobAction(formData: FormData): Promise<void> {
  const raw = formData.get('job');
  const id = typeof raw === 'string' ? raw : '';
  if (id !== 'sync' && id !== 'prune') return;
  await runDueJobs([id]);
  revalidatePath('/crons');
  revalidatePath('/');
  revalidatePath('/logs');
}

/** On/off switch on /crons — a disabled job is skipped by the tick. */
export async function toggleJobAction(formData: FormData): Promise<void> {
  const rawJob = formData.get('job');
  const job = typeof rawJob === 'string' ? rawJob : '';
  const enabled = formData.get('enabled') === '1';
  if (job !== 'sync' && job !== 'prune') return;
  setJobEnabled(job, enabled);
  revalidatePath('/crons');
}
