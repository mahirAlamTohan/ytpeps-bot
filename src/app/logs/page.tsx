import { IconListDetails } from '@tabler/icons-react';
import { listActivity } from '@/features/activity/server/activity';
import { LogsTable } from '@/features/activity/components/logs-table';

export const dynamic = 'force-dynamic';

export default function LogsPage() {
  const rows = listActivity(200);

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Activity</h1>
          <p className="mt-1 max-w-[640px] text-[12px] text-front-200">
            Every quote, placed order, failure, config save, account or address edit, and sync run — newest first.
          </p>
        </div>
      </div>

      <LogsTable rows={rows} />

      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-front-300">
        <IconListDetails size={12} />
        Kept in the same SQLite file as everything else — trim it whenever you like, it&apos;s only a log.
      </p>
    </main>
  );
}
