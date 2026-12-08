export const dynamic = 'force-dynamic';

import { desc } from 'drizzle-orm';
import { IconCalendarStats, IconTerminal2 } from '@tabler/icons-react';
import { db } from '@/lib/db';
import { syncRuns } from '@/lib/db/schema';
import { jobList } from '@/lib/cron';
import { getSetting } from '@/lib/settings';
import { CronPanel } from '@/components/cron-panel';

export default function CronsPage() {
  const jobs = jobList();
  const retentionDays = Math.max(1, Number(getSetting('cron.retentionDays')) || 30);
  const runs = db.select().from(syncRuns).orderBy(desc(syncRuns.id)).limit(6).all();

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-6">
      <div className="mb-5">
        <h1 className="text-[20px] font-semibold tracking-tight">Crons</h1>
        <p className="mt-1 max-w-[680px] text-[12px] text-front-200">
          One system cron ticks every minute; the app decides which job is due, so every interval here is live the
          moment you save it. Sync is what turns a store-side change — a cancellation, a tracking number — into an alert
          on the dashboard.
        </p>
      </div>

      <CronPanel jobs={jobs} retentionDays={retentionDays} />

      <section className="mt-4 rounded-lg border border-base-300 bg-base-100">
        <header className="flex items-center gap-2 border-b border-base-300 bg-base-200 px-4 py-2.5">
          <IconCalendarStats size={16} className="text-front-300" />
          <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Recent sync runs</h2>
          <span className="ml-auto text-[11px] text-front-300">{runs.length} shown</span>
        </header>
        {runs.length === 0 ? (
          <p className="px-4 py-6 text-center text-[12px] text-front-300">No sync has run yet.</p>
        ) : (
          <ul className="divide-y divide-base-300/60">
            {runs.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2 text-[11px]">
                <span className={`size-1.5 shrink-0 rounded-full ${r.ok ? 'bg-success' : 'bg-danger'}`} />
                <span className="tabular text-front-300">
                  {new Date(r.startedAt).toLocaleString(undefined, {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <span className="text-front-300">{r.source}</span>
                <span className={`min-w-0 flex-1 truncate ${r.ok ? 'text-front-200' : 'text-danger'}`}>
                  {r.detail ?? (r.ok ? 'ok' : 'failed')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-4 rounded-lg border border-base-300 bg-base-100 p-4">
        <div className="flex items-center gap-2">
          <IconTerminal2 size={15} className="text-front-300" />
          <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Server crontab</h2>
        </div>
        <p className="mt-2 text-[11px] text-front-300">
          One line, once. It reads <code className="text-front-200">.env</code> itself, so no secrets live in crontab.
        </p>
        <pre className="mt-2 overflow-x-auto rounded-md border border-base-300 bg-base-200 p-3 font-mono text-[11px] leading-5 text-front-200">
          {'* * * * * /opt/pilljot/scripts/cron.sh >> /var/log/pilljot-cron.log 2>&1'}
        </pre>
        <p className="mt-2 text-[11px] text-front-300">
          Without a crontab the app still works — nothing breaks, you just stop receiving new tracking numbers and
          cancellation alerts. Run a job by hand from this page whenever you want.
        </p>
      </section>
    </main>
  );
}
