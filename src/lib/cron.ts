import { desc, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { activity, kv, syncRuns } from '@/lib/db/schema';
import { getSetting, setSetting } from '@/lib/settings';
import { logActivity } from '@/lib/activity';
import { pruneNotifications } from '@/lib/notifications';
import { runSync } from '@/lib/sync';

export type JobId = 'sync' | 'prune';

export type Job = {
  id: JobId;
  label: string;
  description: string;
  everyMinutes: number;
  lastAt: string | null;
  nextAt: string;
  due: boolean;
  enabled: boolean;
};

const MINUTE = 60_000;

function minutes(key: string, fallback: number): number {
  const n = Number(getSetting(key));
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}

function kvGet(key: string): string | null {
  return db.select().from(kv).where(eq(kv.key, key)).get()?.value ?? null;
}

function kvSet(key: string, value: string): void {
  const at = new Date().toISOString();
  db.insert(kv)
    .values({ key, value, updatedAt: at })
    .onConflictDoUpdate({ target: kv.key, set: { value, updatedAt: at } })
    .run();
}

function lastRunAt(job: JobId): string | null {
  const stored = kvGet(LAST_KEY[job]);
  if (stored) return stored;
  if (job === 'sync') {
    // fall back to the sync ledger so an existing install is not "due" on boot
    const row = db.select().from(syncRuns).orderBy(desc(syncRuns.id)).limit(1).get();
    return row?.finishedAt ?? row?.startedAt ?? null;
  }
  return null;
}

function intervalFor(job: JobId): number {
  return job === 'sync' ? minutes('cron.syncMinutes', 10) : minutes('cron.pruneMinutes', 1440);
}

const ENABLED_KEY: Record<JobId, string> = {
  sync: 'cron.syncEnabled',
  prune: 'cron.pruneEnabled',
};

const LAST_KEY: Record<JobId, string> = {
  sync: 'cron.last.sync',
  prune: 'cron.last.prune',
};

/** In-process guard so a slow job is never entered twice by a second tick. */
const RUNNING = new Set<JobId>();

/** '0' disables the job for the automatic tick; a forced run still works. */
function jobEnabled(job: JobId): boolean {
  return getSetting(ENABLED_KEY[job]) !== '0';
}

export function setJobEnabled(job: JobId, enabled: boolean): void {
  setSetting(ENABLED_KEY[job], enabled ? '1' : '0');
}

export function jobList(): Job[] {
  return (['sync', 'prune'] as const).map((id) => {
    const everyMinutes = intervalFor(id);
    const enabled = jobEnabled(id);
    const lastAt = lastRunAt(id);
    const nextAt = lastAt
      ? new Date(new Date(lastAt).getTime() + everyMinutes * MINUTE).toISOString()
      : new Date().toISOString();
    return {
      id,
      label: id === 'sync' ? 'Store sync' : 'Prune history',
      description:
        id === 'sync'
          ? 'Pulls products, orders, statuses and tracking numbers. Emits the alerts you see on the dashboard.'
          : 'Deletes activity rows and read notifications older than the retention window.',
      everyMinutes,
      lastAt,
      nextAt,
      due: enabled && Date.now() >= new Date(nextAt).getTime(),
      enabled,
    };
  });
}

function prune(): { activityRows: number; notifications: number; days: number } {
  const days = minutes('cron.retentionDays', 30);
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const activityRows = db
    .delete(activity)
    .where(sql`${activity.at} < ${cutoff}`)
    .run().changes;
  const notifications = pruneNotifications(days);
  logActivity({
    kind: 'cron',
    level: 'info',
    title: 'Pruned old records',
    detail: `${activityRows} activity · ${notifications} notifications older than ${days}d`,
  });
  return { activityRows, notifications, days };
}

type JobResult = {
  id: JobId;
  ok: boolean;
  skipped?: boolean;
  message: string;
};

/**
 * Runs every job that is due. `force` runs a job regardless of its interval —
 * that is what the "Run now" button and `POST /api/cron?force=sync` use.
 */
export async function runDueJobs(force: JobId[] = []): Promise<JobResult[]> {
  const out: JobResult[] = [];

  for (const job of jobList()) {
    if (!job.enabled && !force.includes(job.id)) {
      out.push({ id: job.id, ok: true, skipped: true, message: 'switched off' });
      continue;
    }
    if (!job.due && !force.includes(job.id)) {
      out.push({ id: job.id, ok: true, skipped: true, message: `next run ${job.nextAt}` });
      continue;
    }
    // A slow sync must not be entered twice by a second tick.
    if (RUNNING.has(job.id)) {
      out.push({ id: job.id, ok: true, skipped: true, message: 'already running' });
      continue;
    }

    const startedAt = new Date().toISOString();
    RUNNING.add(job.id);
    // Stamped before the work, so a failing job waits its full interval instead
    // of retrying (and re-alerting) on every tick.
    kvSet(LAST_KEY[job.id], startedAt);
    try {
      if (job.id === 'sync') {
        if (process.env.DEMO_MODE !== 'false') {
          // Demo mode has no store credentials; polling would only produce a
          // failure alert every interval.
          out.push({ id: job.id, ok: true, skipped: true, message: 'demo mode — store sync disabled' });
          continue;
        }
        const r = await runSync('cron');
        out.push({
          id: job.id,
          ok: true,
          message: `${r.products} products · ${r.seen} orders seen · ${r.tracking} with tracking`,
        });
      } else {
        const r = prune();
        out.push({
          id: job.id,
          ok: true,
          message: `${r.activityRows} activity rows, ${r.notifications} notifications cleared (${r.days}d)`,
        });
      }
    } catch (err) {
      out.push({ id: job.id, ok: false, message: err instanceof Error ? err.message : String(err) });
    } finally {
      RUNNING.delete(job.id);
    }
  }

  return out;
}
