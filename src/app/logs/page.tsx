import { IconListDetails, IconDownload } from '@tabler/icons-react';
import { listActivity } from '@/lib/activity';
import { LogsTable } from '@/components/logs-table';

export const dynamic = 'force-dynamic';

export default function LogsPage() {
  const rows = listActivity(200);

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Activity</h1>
          <p className="mt-1 max-w-[640px] text-[12px] text-front-200">
            Every quote, placed order, failure, config save, profile or address edit, and sync run — newest first.
            Refreshes once a minute on its own.
          </p>
        </div>
        <a
          href="/api/logs"
          className="flex items-center gap-1.5 rounded-md border border-base-300 px-2.5 py-1.5 text-[11px] text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
        >
          <IconDownload size={13} />
          raw json
        </a>
      </div>

      <LogsTable initial={rows} cursor={rows[0]?.id ?? 0} />

      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-front-300">
        <IconListDetails size={12} />
        Kept in the same SQLite file as everything else — trim it whenever you like, it&apos;s only a log.
      </p>
    </main>
  );
}
