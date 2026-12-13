import { NextResponse } from 'next/server';
import { jobList, runDueJobs, type JobId } from '@/features/sync/server/cron';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const JOB_IDS: JobId[] = ['sync', 'prune'];

function authorised(req: Request): boolean {
  const secret = process.env.SYNC_SECRET;
  // Fail closed: an unset secret must not turn the scheduler into an open door
  // that can trigger a prune (a delete) for anyone who finds the URL.
  if (!secret) return false;
  const given = req.headers.get('x-sync-secret');
  return typeof given === 'string' && given.length === secret.length && given === secret;
}

/**
 * POST /api/cron — the once-a-minute system tick.
 * Runs only the jobs whose interval has elapsed, so cadence is editable in the
 * UI without touching crontab. `?force=sync` (or force=prune, force=all) runs
 * regardless — that is what the Run now buttons use.
 */
export async function POST(req: Request) {
  if (!authorised(req)) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });

  const forceParam = new URL(req.url).searchParams.get('force');
  const force: JobId[] =
    forceParam === 'all' ? JOB_IDS : forceParam && JOB_IDS.includes(forceParam as JobId) ? [forceParam as JobId] : [];

  try {
    const results = await runDueJobs(force);
    const failed = results.filter((r) => !r.ok);
    return NextResponse.json({ ok: failed.length === 0, results }, { status: failed.length ? 502 : 200 });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}

export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  return NextResponse.json({ ok: true, jobs: jobList() });
}
