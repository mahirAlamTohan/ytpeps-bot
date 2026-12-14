export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { IconBell, IconCheck, IconListDetails } from '@tabler/icons-react';
import { listNotifications, unreadCount } from '@/features/notifications/server/notifications';
import { markAllReadAction } from '@/features/notifications/server/actions';
import { NotificationsList } from '@/features/notifications/components/notifications-list';

export default function NotificationsPage() {
  const rows = listNotifications(200);
  const unread = unreadCount();

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight">
            <IconBell size={18} className="text-front-300" />
            Notifications
          </h1>
          <p className="mt-1 max-w-[640px] text-[12px] text-front-200">
            Orders placed from the desk, cancellations, and what changed at the store: tracking numbers and status
            moves. The list updates on its own — no reload needed.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="tabular text-[11px] text-front-300">
            {unread > 0 ? `${unread} unread` : 'all read'} · {rows.length} total
          </span>
          <Link
            href="/logs"
            className="flex items-center gap-1.5 rounded-md border border-base-300 px-2.5 py-1.5 text-[11px] text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
          >
            <IconListDetails size={13} />
            activity log
          </Link>
          {unread > 0 ? (
            <form action={markAllReadAction}>
              <button
                type="submit"
                className="flex items-center gap-1.5 rounded-md border border-primary-500 bg-primary-500 px-2.5 py-1.5 text-[11px] text-primary-foreground transition-colors hover:bg-primary-600"
              >
                <IconCheck size={13} />
                mark all read
              </button>
            </form>
          ) : null}
        </div>
      </div>

      <NotificationsList rows={rows} />
    </main>
  );
}
