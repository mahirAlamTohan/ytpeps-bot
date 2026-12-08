'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { issueSession, passwordMatches, SESSION_COOKIE } from '@/lib/auth';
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
  jar.set(session.name, session.value, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: session.maxAge,
  });
  redirect(next);
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect('/login');
}
