import { NextResponse } from 'next/server';
import { latestNotificationId, unreadCount } from '@/features/notifications/server/notifications';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Tiny probe the shell polls so the bell and the notifications list stay live.
 * It returns only two numbers; when either changes the client refreshes the
 * server components instead of duplicating the list logic in the browser.
 */
export async function GET() {
  return NextResponse.json(
    { unread: unreadCount(), latestId: latestNotificationId() },
    { headers: { 'cache-control': 'no-store' } },
  );
}
