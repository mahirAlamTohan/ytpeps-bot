'use client';

import { useActionState, useState } from 'react';
import { IconUserCircle, IconTrash, IconLock, IconPlugConnected } from '@tabler/icons-react';
import { emptyForm, type FormState } from '@/features/settings/server/state';
import { connectAccount, disconnectAccount } from '@/features/settings/server/actions';
import { IconButton } from '@/components/ui/icon-button';
import { Spinner } from '@/components/ui/spinner';

export type Account = { label: string; emailMasked: string; lastUsedAt: string | null } | null;

const input =
  'w-full rounded-md border border-base-300 bg-base-100 px-2.5 py-1.5 text-[12px] text-front-100 outline-none placeholder:text-front-300/70 focus:border-primary-400';
const label = 'micro mb-1 block';

function ConnectAccount() {
  const [state, action, pending] = useActionState<FormState, FormData>(connectAccount, emptyForm);

  return (
    <form action={action} className="p-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <div>
          <label className={label} htmlFor="a-label">
            Label
          </label>
          <input id="a-label" name="label" placeholder="Spyder Buys" className={input} />
        </div>
        <div>
          <label className={label} htmlFor="a-email">
            Store email
          </label>
          <input id="a-email" name="email" type="email" required placeholder="you@example.com" className={input} />
        </div>
        <div>
          <label className={label} htmlFor="a-pass">
            Password
          </label>
          <input id="a-pass" name="password" type="password" required placeholder="store password" className={input} />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className="flex items-center gap-1.5 rounded-md border border-primary-500 bg-primary-500 px-3 py-1.5 text-[11px] uppercase tracking-[0.09em] text-primary-foreground hover:bg-primary-600 disabled:opacity-60"
        >
          {pending ? <Spinner size={11} /> : <IconPlugConnected size={12} />}
          {pending ? 'connecting' : 'connect account'}
        </button>
        <span className="ml-auto flex items-center gap-1.5 text-[10px] text-front-300">
          <IconLock size={12} /> AES-256-GCM at rest
        </span>
      </div>

      {state.message ? (
        <p className={`mt-2 text-[11px] ${state.ok ? 'text-success' : 'text-danger'}`}>{state.message}</p>
      ) : null}
    </form>
  );
}

export function AccountPanel({ account }: { account: Account }) {
  const [confirming, setConfirming] = useState(false);

  if (!account) {
    return (
      <section id="account" className="scroll-mt-24 rounded-xl border border-base-300">
        <header className="flex items-center gap-2 border-b border-base-300 bg-base-200 px-4 py-2.5">
          <IconUserCircle size={16} className="text-front-300" />
          <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Store account</h2>
          <span className="ml-auto text-[11px] text-warning">not connected</span>
        </header>
        <ConnectAccount />
      </section>
    );
  }

  return (
    <section id="account" className="scroll-mt-24 rounded-xl border border-base-300">
      <header className="flex items-center gap-2 border-b border-base-300 bg-base-200 px-4 py-2.5">
        <IconUserCircle size={16} className="text-front-300" />
        <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Store account</h2>
        <span className="ml-auto text-[11px] text-success">connected</span>
      </header>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
        <span className="text-[12px] text-front-100">{account.label}</span>
        <span className="text-[11px] text-front-300">{account.emailMasked}</span>
        {account.lastUsedAt ? (
          <span className="text-[10px] text-front-300">used {account.lastUsedAt.slice(0, 10)}</span>
        ) : null}

        <div className="ml-auto flex items-center gap-2">
          {confirming ? (
            <>
              <span className="text-[11px] text-danger">Disconnect?</span>
              <form action={disconnectAccount}>
                <button
                  type="submit"
                  className="rounded-md border border-danger/50 bg-danger/[0.08] px-2 py-1 text-[11px] text-danger hover:bg-danger/[0.14]"
                >
                  yes, disconnect
                </button>
              </form>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="text-[11px] text-front-300 hover:text-front-100"
              >
                cancel
              </button>
            </>
          ) : (
            <IconButton label="Disconnect account" onClick={() => setConfirming(true)} danger>
              <IconTrash size={13} />
            </IconButton>
          )}
        </div>
      </div>

      <p className="border-t border-base-300/60 px-4 py-2 text-[11px] text-front-300">
        Orders already placed stay recorded. Disconnecting wipes the saved password; to use a different account,
        disconnect first and connect again — the login cannot be edited in place.
      </p>
    </section>
  );
}
