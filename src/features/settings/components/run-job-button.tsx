'use client';

import { useActionState } from 'react';
import { IconPlayerPlay } from '@tabler/icons-react';
import { runJobAction, type JobActionResult } from '@/features/sync/server/job-actions';
import { Spinner } from '@/components/ui/spinner';

/**
 * "run now" for one scheduled job.
 *
 * The button used to be a bare form action with no state: the run happened, the
 * page revalidated, and the operator saw nothing — indistinguishable from a
 * dead button. Now it owns its pending state and its result.
 */
export function RunJobButton({ jobId }: { jobId: string }) {
  const [state, action, pending] = useActionState<JobActionResult | null, FormData>(runJobAction, null);

  return (
    <div className="shrink-0 text-right">
      <form action={action}>
        <input type="hidden" name="job" value={jobId} />
        <button
          type="submit"
          disabled={pending}
          title="Runs even if the switch is off"
          className="flex items-center gap-1.5 rounded-md border border-base-300 px-2.5 py-1.5 text-[11px] text-front-200 transition-colors hover:border-primary-400 hover:text-front-100 disabled:opacity-60"
        >
          {pending ? <Spinner size={11} /> : <IconPlayerPlay size={12} />}
          {pending ? 'running' : 'run now'}
        </button>
      </form>
      {state ? (
        <p
          className={`mt-1 max-w-[240px] truncate text-[10px] ${state.ok ? 'text-success' : 'text-danger'}`}
          title={state.message}
        >
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
