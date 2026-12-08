import { NextResponse, type NextRequest } from 'next/server';
import { authRequired, SESSION_COOKIE, verifySession } from '@/lib/auth';

/**
 * One gate for the entire desk.
 *
 * Exempt: the login page itself, the scheduler endpoint (its own shared secret),
 * the health probe, and Next's static assets. Everything else — every page and
 * every route handler — needs a valid session cookie.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/cron') || pathname.startsWith('/api/health')) return NextResponse.next();
  if (pathname === '/login') return NextResponse.next();

  if (!authRequired()) return NextResponse.next();

  const ok = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();

  // Not configured in production: refuse rather than serve the desk to strangers.
  if (process.env.NODE_ENV === 'production' && !process.env.APP_PASSWORD) {
    return new NextResponse('This desk has no password configured. Set APP_PASSWORD and restart.', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Static assets and the favicon skip the gate entirely.
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
