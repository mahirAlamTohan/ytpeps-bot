'use client';

import { useEffect } from 'react';
import { IconAlertTriangle } from '@tabler/icons-react';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Lands in the server log through the console bridge; the digest is what a
    // support message should quote.
    console.error('page error', error.digest ?? '', error.message);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-[1280px] flex-col items-center justify-center px-4">
      <div className="w-full max-w-[420px] rounded-lg border border-danger/40 bg-danger/[0.05] p-4">
        <div className="flex items-center gap-2 text-danger">
          <IconAlertTriangle size={16} />
          <h1 className="text-[13px] font-semibold">This page failed to render</h1>
        </div>
        <p className="mt-2 text-[12px] text-front-200">
          Nothing was lost — the data lives in the local database. Retry; if it keeps failing, check the server log for
          this digest.
        </p>
        {error.digest ? (
          <p className="tabular mt-2 text-[11px] text-front-300">
            digest <span className="text-front-200">{error.digest}</span>
          </p>
        ) : null}
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={reset}
            className="rounded-md border border-primary-500 bg-primary-500 px-3 py-1.5 text-[11px] text-primary-foreground transition-colors hover:bg-primary-600"
          >
            retry
          </button>
          <a
            href="/"
            className="rounded-md border border-base-300 px-3 py-1.5 text-[11px] text-front-200 transition-colors hover:border-primary-400 hover:text-front-100"
          >
            back to dashboard
          </a>
        </div>
      </div>
    </main>
  );
}
