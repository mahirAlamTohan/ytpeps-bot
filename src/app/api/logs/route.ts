import { NextResponse } from 'next/server';
import { activitySince, listActivity } from '@/lib/activity';

export const dynamic = 'force-dynamic';

/**
 * GET /api/logs?since=123 — rows newer than the cursor, oldest first.
 * Without `since`, the latest 200 rows newest-first (used by other clients).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const since = Number(url.searchParams.get('since') ?? '');

  if (Number.isFinite(since) && since > 0) {
    const rows = activitySince(since);
    return NextResponse.json({ rows, cursor: rows.at(-1)?.id ?? since }, { headers: { 'cache-control': 'no-store' } });
  }

  const rows = listActivity(200);
  return NextResponse.json({ rows, cursor: rows[0]?.id ?? 0 }, { headers: { 'cache-control': 'no-store' } });
}
