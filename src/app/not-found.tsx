import Link from 'next/link';
import { IconMapPinOff } from '@tabler/icons-react';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-[1280px] flex-col items-center justify-center px-4">
      <div className="text-center">
        <IconMapPinOff size={22} className="mx-auto text-front-300" />
        <h1 className="mt-3 text-[15px] font-semibold">No such page</h1>
        <p className="mt-1 text-[12px] text-front-300">That URL is not part of the desk.</p>
        <Link
          href="/"
          className="mt-4 inline-block rounded-md border border-base-300 px-3 py-1.5 text-[11px] text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
        >
          back to dashboard
        </Link>
      </div>
    </main>
  );
}
