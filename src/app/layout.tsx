import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppShell } from '@/components/shell/app-shell';
import { activeProfile } from '@/features/store/server/profiles';
import { latestNotificationId, unreadCount } from '@/features/notifications/server/notifications';
import { LiveRefresh } from '@/features/notifications/components/live-refresh';
import { authConfigured } from '@/features/auth/server/auth';

export const metadata: Metadata = {
  title: 'PillJot · order desk',
  description: 'Bulk ordering desk for ytpeps.com — paste an address and an order list, price it, place it.',
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f7f8fa',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  let activeAccount: string | null = null;
  let unread = 0;
  let latestId = 0;
  try {
    activeAccount = activeProfile()?.label ?? null;
    unread = unreadCount();
    latestId = latestNotificationId();
  } catch {
    activeAccount = null;
  }

  return (
    <html lang="en">
      <body className="min-h-dvh bg-base-100 text-front-100">
        <AppShell
          ordersEnabled={process.env.ALLOW_ORDERS === 'true'}
          profileLabel={activeAccount}
          unread={unread}
          authEnabled={authConfigured()}
        >
          <LiveRefresh latestId={latestId} unread={unread} />
          {children}
        </AppShell>
      </body>
    </html>
  );
}
