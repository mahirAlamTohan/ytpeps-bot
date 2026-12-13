'use server';

import { revalidatePath } from 'next/cache';
import { runDueJobs, setJobEnabled } from '@/features/sync/server/cron';

export type JobActionResult = { ok: boolean; message: string };

/** "Run now" in Settings → Schedules — force a single job past its interval. */
export async function runJobAction(_prev: JobActionResult | null, formData: FormData): Promise<JobActionResult> {
  const raw = formData.get('job');
  const id = typeof raw === 'string' ? raw : '';
  if (id !== 'sync' && id !== 'prune') return { ok: false, message: 'Unknown job.' };

  const [result] = await runDueJobs([id]);
  revalidatePath('/settings');
  revalidatePath('/');
  revalidatePath('/logs');

  if (!result) return { ok: false, message: 'The job did not report a result.' };
  return { ok: result.ok, message: result.message };
}

/** On/off switch in Settings → Schedules — a disabled job is skipped by the tick. */
export async function toggleJobAction(formData: FormData): Promise<void> {
  const rawJob = formData.get('job');
  const job = typeof rawJob === 'string' ? rawJob : '';
  const enabled = formData.get('enabled') === '1';
  if (job !== 'sync' && job !== 'prune') return;
  setJobEnabled(job, enabled);
  revalidatePath('/settings');
}
