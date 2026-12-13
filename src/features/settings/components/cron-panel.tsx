'use client';

import { useActionState } from 'react';
import { IconRefresh, IconPlayerPlay, IconClockPlay } from '@tabler/icons-react';
import { saveConfig } from '@/features/settings/server/actions';
import { runJobAction, toggleJobAction } from '@/features/sync/server/job-actions';
import { emptyForm, type FormState } from '@/features/settings/server/state';
import { clockTime, dueInAt, timeAgoAt } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { Spinner } from '@/components/ui/spinner';

type Job = {
  id: string;
  label: string;
  description: string;
  everyMinutes: number;
  lastAt: string | null;
  nextAt: string;
  due: boolean;
  enabled: boolean;
};

const input =
  'w-full rounded-md border border-base-300 bg-base-100 px-2.5 py-1.5 text-[12px] text-front-100 outline-none transition-colors placeholder:text-front-300/70 focus:border-primary-400';

export function CronPanel({ jobs, retentionDays }: { jobs: Job[]; retentionDays: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveConfig, emptyForm);
  // Relative times are computed from a clock that only exists after mount, so the
  // server HTML and the first client render agree.
  const now = useNow(30_000);

  return (
    <div className="space-y-4">
      {/* jobs */}
      <section className="rounded-lg border border-base-300 bg-base-100">
        <header className="flex items-center gap-2 border-b border-base-300 bg-base-200 px-4 py-2.5">
          <IconClockPlay size={16} className="text-front-300" />
          <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Jobs</h2>
          <span className="ml-auto text-[11px] text-front-300">one system tick per minute decides what is due</span>
        </header>

        <ul className="divide-y divide-base-300/60">
          {jobs.map((job) => (
            <li key={job.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className={`text-[13px] ${job.enabled ? 'text-front-100' : 'text-front-300'}`}>
                    {job.label}
                  </span>
                  <span
                    className={`rounded-sm border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${
                      !job.enabled
                        ? 'border-base-300 text-front-300'
                        : job.due
                          ? 'border-success/40 text-success'
                          : 'border-base-300 text-front-300'
                    }`}
                  >
                    {!job.enabled ? 'off' : job.due ? 'due' : 'scheduled'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-front-300">{job.description}</p>
                <p className="tabular mt-1 text-[11px] text-front-300">
                  every {job.everyMinutes}m · last {now ? timeAgoAt(job.lastAt, now) : '—'} · next{' '}
                  {now ? dueInAt(job.nextAt, now) : clockTime(job.nextAt)}
                </p>
              </div>

              <form action={toggleJobAction} className="shrink-0">
                <input type="hidden" name="job" value={job.id} />
                <input type="hidden" name="enabled" value={job.enabled ? '0' : '1'} />
                <button
                  type="submit"
                  role="switch"
                  aria-checked={job.enabled}
                  aria-label={`${job.label}: ${job.enabled ? 'on, click to switch off' : 'off, click to switch on'}`}
                  title={
                    job.enabled
                      ? 'On — the tick runs it. Click to switch off.'
                      : 'Off — the tick skips it. Click to switch on.'
                  }
                  className={`relative h-5 w-9 rounded-full border transition-colors ${
                    job.enabled ? 'border-primary-500 bg-primary-500/80' : 'border-base-300 bg-base-300'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 size-3.5 rounded-full bg-base-100 transition-all ${
                      job.enabled ? 'left-[18px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </form>

              <form action={runJobAction}>
                <input type="hidden" name="job" value={job.id} />
                <button
                  type="submit"
                  title="Runs even if the switch is off"
                  className="flex items-center gap-1.5 rounded-md border border-base-300 px-2.5 py-1.5 text-[11px] text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
                >
                  <IconPlayerPlay size={12} />
                  run now
                </button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      {/* intervals */}
      <form action={action} className="rounded-lg border border-base-300 bg-base-100">
        <header className="flex items-center gap-2 border-b border-base-300 bg-base-200 px-4 py-2.5">
          <IconRefresh size={16} className="text-front-300" />
          <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Intervals</h2>
          <span className="ml-auto text-[11px] text-front-300">saved to the database, applied on the next tick</span>
        </header>

        <div className="grid gap-3 p-4 sm:grid-cols-3">
          <div>
            <label className="micro mb-1 block" htmlFor="cron.syncMinutes">
              Sync every (minutes)
            </label>
            <input
              id="cron.syncMinutes"
              name="cron.syncMinutes"
              type="number"
              min={1}
              max={1440}
              defaultValue={jobs.find((j) => j.id === 'sync')?.everyMinutes ?? 10}
              className={input}
            />
            <p className="mt-1 text-[10px] text-front-300">How often the store is polled for statuses and tracking.</p>
          </div>
          <div>
            <label className="micro mb-1 block" htmlFor="cron.pruneMinutes">
              Prune every (minutes)
            </label>
            <input
              id="cron.pruneMinutes"
              name="cron.pruneMinutes"
              type="number"
              min={1}
              max={43200}
              defaultValue={jobs.find((j) => j.id === 'prune')?.everyMinutes ?? 1440}
              className={input}
            />
            <p className="mt-1 text-[10px] text-front-300">1440 = once a day.</p>
          </div>
          <div>
            <label className="micro mb-1 block" htmlFor="cron.retentionDays">
              Keep history (days)
            </label>
            <input
              id="cron.retentionDays"
              name="cron.retentionDays"
              type="number"
              min={1}
              max={3650}
              defaultValue={retentionDays}
              className={input}
            />
            <p className="mt-1 text-[10px] text-front-300">Older activity and read notifications are deleted.</p>
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-base-300 px-4 py-2.5">
          <button
            type="submit"
            disabled={pending}
            className="rounded-md border border-primary-500 bg-primary-500 px-4 py-1.5 text-[11px] uppercase tracking-[0.09em] text-primary-foreground transition-colors hover:bg-primary-600 disabled:opacity-60"
          >
            {pending ? 'saving' : 'save intervals'}
            {pending ? <Spinner /> : null}
          </button>
          {state.message ? (
            <span className={`text-[11px] ${state.ok ? 'text-success' : 'text-danger'}`}>{state.message}</span>
          ) : null}
        </div>
      </form>
    </div>
  );
}
