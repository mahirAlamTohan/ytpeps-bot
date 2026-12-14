export const dynamic = 'force-dynamic';

import { desc } from 'drizzle-orm';
import { IconCalendarStats, IconTerminal2 } from '@tabler/icons-react';
import { db } from '@/lib/db';
import { addresses, syncRuns } from '@/lib/db/schema';
import { profileView } from '@/features/store/server/profiles';
import { getSetting, getSettingsForUi, lastSavedAt } from '@/features/settings/server/settings';
import { jobList } from '@/features/sync/server/cron';
import { SettingsPanels } from '@/features/settings/components/settings-panels';
import { ConfigForm } from '@/features/settings/components/config-form';
import { CronPanel } from '@/features/settings/components/cron-panel';
import { SettingsNav } from '@/features/settings/components/settings-nav';

/**
 * A sync run stores a JSON blob of counts. Show that as a sentence, not as the
 * raw object it was saved as.
 */
function runSummary(detail: string | null, ok: boolean): string {
  if (!ok) return detail?.slice(0, 200) ?? 'failed';
  if (!detail) return 'ok';
  try {
    const d = JSON.parse(detail) as Record<string, unknown>;
    const parts: string[] = [];
    const pl = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    if (typeof d.products === 'number') parts.push(pl(d.products, 'product'));
    if (typeof d.addresses === 'number') parts.push(pl(d.addresses, 'address', 'addresses'));
    if (typeof d.seen === 'number') parts.push(pl(d.seen, 'order'));
    if (typeof d.tracking === 'number') parts.push(`${d.tracking} tracked`);
    if (typeof d.alerts === 'number') parts.push(pl(d.alerts, 'alert'));
    return parts.length ? parts.join(' · ') : 'ok';
  } catch {
    return detail.slice(0, 200);
  }
}

export default function SettingsPage() {
  const savedAt = lastSavedAt();
  const account = profileView();
  const jobs = jobList();
  const retentionDays = Math.max(1, Number(getSetting('cron.retentionDays')) || 30);
  const runs = db.select().from(syncRuns).orderBy(desc(syncRuns.id)).limit(6).all();

  const addressRows = db
    .select({
      id: addresses.id,
      label: addresses.label,
      name: addresses.name,
      street: addresses.street,
      apt: addresses.apt,
      city: addresses.city,
      region: addresses.region,
      postalCode: addresses.postalCode,
      phone: addresses.phone,
      isDefault: addresses.isDefault,
    })
    .from(addresses)
    .all();

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-6">
      <div className="mb-5">
        <h1 className="text-[20px] font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 max-w-[720px] text-[12px] text-front-200">
          Store connection, freight rules, the example paste and the schedules all live in the database — no redeploy
          needed. Below the form: the store account you order as, the address book you order to, and the jobs that keep
          the mirror honest.
        </p>
        <p className="mt-1 text-[11px] text-front-300">
          {savedAt ? `Last saved ${new Date(savedAt).toLocaleString()}` : 'Nothing saved yet'}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[190px_minmax(0,1fr)]">
        <SettingsNav />

        <div className="min-w-0 space-y-8 pb-[35vh]">
        <ConfigForm values={getSettingsForUi()} />

        <section>
          <h2 className="micro mb-2">Schedules</h2>
          <p className="mb-3 max-w-[680px] text-[12px] text-front-200">
            One system cron ticks every minute; the app decides which job is due, so every interval here is live the
            moment you save it. Sync is what turns a store-side change — a cancellation, a tracking number — into an
            alert on the dashboard.
          </p>
          <CronPanel jobs={jobs} retentionDays={retentionDays} />
        </section>

        <section id="sync-runs" className="scroll-mt-24 rounded-xl border border-base-300 bg-base-100">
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
                <li key={r.id} className="flex flex-col gap-0.5 px-4 py-2 text-[11px] sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-3 sm:gap-y-1">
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
                  <span className={`min-w-0 text-[11px] sm:flex-1 ${r.ok ? 'text-front-200' : 'text-danger'}`}>
                    {runSummary(r.detail, r.ok)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="crontab" className="scroll-mt-24 rounded-xl border border-base-300 bg-base-100 p-4">
          <div className="flex items-center gap-2">
            <IconTerminal2 size={15} className="text-front-300" />
            <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Server crontab</h2>
          </div>
          <p className="mt-2 text-[11px] text-front-300">
            One line, once. It reads <code className="text-front-200">.env</code> itself, so no secrets live in crontab.
          </p>
          <pre className="mt-2 overflow-x-auto whitespace-pre rounded-md border border-base-300 bg-base-200 p-3 font-mono text-[11px] leading-5 text-front-200">
            {'* * * * * /opt/pilljot/scripts/cron.sh >> /var/log/pilljot-cron.log 2>&1'}
          </pre>
          <p className="mt-2 text-[11px] text-front-300">
            Without a crontab the app still works — nothing breaks, you just stop receiving new tracking numbers and
            cancellation alerts. Run a job by hand from this page whenever you want.
          </p>
        </section>

        <SettingsPanels account={account} addresses={addressRows} />
        </div>
      </div>
    </main>
  );
}
