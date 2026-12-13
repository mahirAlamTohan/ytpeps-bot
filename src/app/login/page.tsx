import type { Metadata } from 'next';
import { IconBox } from '@tabler/icons-react';
import { LoginForm } from '@/features/auth/components/login-form';
import { authConfigured } from '@/features/auth/server/auth';

export const metadata: Metadata = { title: 'Unlock · PillJot', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const configured = authConfigured();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-7xl flex-col items-center justify-center px-4">
      <div className="w-full max-w-85">
        <div className="mb-6 flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-md border border-base-300 bg-base-200">
            <IconBox size={16} className="text-primary-500" />
          </span>
          <div>
            <p className="text-[13px] font-semibold tracking-tight">PillJot</p>
            <p className="text-[11px] text-front-300">order desk · ytpeps.com</p>
          </div>
        </div>

        {configured ? (
          <LoginForm next={next ?? '/'} />
        ) : (
          <div className="rounded-md border border-warning/40 bg-warning/6 px-3 py-2.5 text-[11px] text-front-200">
            No <code className="text-warning">APP_PASSWORD</code> is set. In development the desk is open; in production
            it answers 503 until you set one.
          </div>
        )}
      </div>
    </main>
  );
}
