'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { issueSession, passwordMatches, SESSION_COOKIE, MARKER_COOKIE } from '@/lib/auth';
import type { LoginState } from '@/app/login/state';

/** Only relative, same-site targets are honoured after login. */
function safeNext(raw: string): string {
  return raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const rawPassword = formData.get('password');
  const rawNext = formData.get('next');
  const password = typeof rawPassword === 'string' ? rawPassword : '';
  const next = safeNext(typeof rawNext === 'string' ? rawNext : '/');

  if (!password) return { message: 'Enter the desk password.' };

  if (!(await passwordMatches(password))) {
    // A short stall is enough to make blind guessing tedious on a one-person app.
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { message: 'That password is not right.' };
  }

  const session = await issueSession();
  const jar = await cookies();
  const secure = process.env.NODE_ENV === 'production';
  jar.set(session.name, session.value, {
    httpOnly: true, // forgot that it only works with http and localhost, not on ip like the one I used for testing...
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
