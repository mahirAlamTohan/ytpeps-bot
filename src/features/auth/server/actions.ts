'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { MARKER_COOKIE, SESSION_COOKIE, issueSession, passwordMatches } from '@/features/auth/server/auth';
import { hitLoginLimit, loginLimitPerMinute } from '@/features/auth/server/rate-limit';
import { logActivity } from '@/features/activity/server/activity';
import { env } from '@/config/env';
import type { LoginState } from '@/app/login/state';

/** Only relative, same-site targets are honoured after login. */
function safeNext(raw: string): string {
  return raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
}

/** x-forwarded-for is set by the reverse proxy; fall back to a single local bucket. */
async function clientKey(): Promise<string> {
  const h = await headers();
  const forwarded = h.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded && forwarded.length > 0) return forwarded;
  const realIp = h.get('x-real-ip');
  return realIp && realIp.length > 0 ? realIp : 'local';
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const rawPassword = formData.get('password');
  const rawNext = formData.get('next');
  const password = typeof rawPassword === 'string' ? rawPassword : '';
  const next = safeNext(typeof rawNext === 'string' ? rawNext : '/');

  const limit = loginLimitPerMinute();
  const { allowed } = hitLoginLimit(await clientKey(), limit);
  if (!allowed) {
    logActivity({
      kind: 'auth',
      level: 'warning',
      title: 'Login rate limit hit',
      detail: `More than ${limit} attempts in a minute from ${await clientKey()}.`,
    });
    return { message: `Too many attempts. Try again in a minute (limit: ${limit}/min).` };
  }

  if (!password) return { message: 'Enter the desk password.' };

  if (!(await passwordMatches(password))) {
    // A short stall is not the defence; the rate limit above is. It does keep a
    // misconfigured script from hammering the HMAC path.
    await new Promise((resolve) => setTimeout(resolve, 250));
    return { message: 'That password is not right.' };
  }

  const session = await issueSession();
  const jar = await cookies();
  const secure = env.isProduction;
  jar.set(session.name, session.value, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure,
    maxAge: session.maxAge,
  });
  // Readable twin of the session, with no secret in it: the browser needs a way
  // to notice that it has been signed out *before* it posts a form.
  jar.set(MARKER_COOKIE, '1', { sameSite: 'lax', path: '/', secure, maxAge: session.maxAge });
  redirect(next);
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(MARKER_COOKIE);
  redirect('/login');
}
