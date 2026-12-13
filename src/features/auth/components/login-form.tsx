'use client';

import { useActionState } from 'react';
import { IconArrowRight, IconLock } from '@tabler/icons-react';
import { emptyLogin, type LoginState } from '@/app/login/state';
import { Spinner } from '@/components/ui/spinner';
import { loginAction } from '@/features/auth/server/actions';

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, emptyLogin);

  return (
    <form action={action} className="w-full max-w-85">
      <input type="hidden" name="next" value={next} />
      <label className="micro mb-1 block text-front-200" htmlFor="password">
        password
      </label>
      <div className="flex items-center gap-2 rounded-md border border-base-300 bg-base-100 px-2.5 focus-within:border-primary-400">
        <IconLock size={13} className="shrink-0 text-front-300" />
        <input
          id="password"
          name="password"
          type="password"
          autoFocus
          autoComplete="current-password"
          className="w-full bg-transparent py-2 text-[13px] text-front-100 outline-none placeholder:text-front-300/70"
          placeholder="••••••••"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-primary-500 bg-primary-500 px-3 py-2 text-[11px] uppercase tracking-[0.09em] text-primary-foreground transition-colors hover:bg-primary-600 disabled:opacity-60"
      >
        {pending ? 'checking' : 'unlock'}
        {pending ? <Spinner /> : <IconArrowRight size={13} />}
      </button>

      <p className={`mt-2 min-h-4 text-[11px] ${state.message ? 'text-danger' : 'text-front-200'}`}>
        {state.message || 'One password for the whole desk.'}
      </p>
    </form>
  );
}
