import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppShell } from '@/components/app-shell';
import { db } from '@/lib/db';
import { profiles } from '@/lib/db/schema';
import { unreadCount } from '@/lib/notifications';
import { authConfigured } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'PillJot · order desk',
  description: 'Bulk ordering desk for ytpeps.com — paste an address and an order list, price it, place it.',
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0b0e14' },
    { media: '(prefers-color-scheme: light)', color: '#f7f8fa' },
  ],
};

// Dark by default; the toggle writes localStorage and flips the class.
const themeScript = `
try {
  var t = localStorage.getItem('pilljot.theme') || localStorage.getItem('ytpeps.theme');
  var dark = t ? t === 'dark' : true;
  document.documentElement.classList.toggle('dark', dark);
} catch (e) { document.documentElement.classList.add('dark'); }
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  let activeProfile: string | null = null;
  let unread = 0;
  try {
    const rows = db.select().from(profiles).all();
    activeProfile = (rows.find((p) => p.isDefault) ?? rows[0])?.label ?? null;
    unread = unreadCount();
  } catch {
    activeProfile = null;
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh bg-base-100 text-front-100">
        <AppShell
          ordersEnabled={process.env.ALLOW_ORDERS === 'true'}
          profileLabel={activeProfile}
          unread={unread}
          authEnabled={authConfigured()}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
