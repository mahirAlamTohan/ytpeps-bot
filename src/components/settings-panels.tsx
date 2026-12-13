'use client';

import { useActionState, useState } from 'react';
import {
  IconUserCircle,
  IconMapPin,
  IconPencil,
  IconTrash,
  IconStar,
  IconStarFilled,
  IconPlus,
  IconLock,
  IconPlugConnected,
} from '@tabler/icons-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { emptyForm, type FormState } from '@/app/settings/state';
import { Spinner } from '@/components/spinner';
import {
  connectAccount,
  disconnectAccount,
  makeDefaultAddress,
  removeAddress,
  saveAddress,
} from '@/app/settings/actions';

type Account = { label: string; emailMasked: string; lastUsedAt: string | null } | null;

type AddressRow = {
  id: number;
  label: string | null;
  name: string;
  street: string;
  apt: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
  phone: string | null;
  isDefault: boolean;
};

const input =
  'w-full rounded-md border border-base-300 bg-base-100 px-2.5 py-1.5 text-[12px] text-front-100 outline-none placeholder:text-front-300/70 focus:border-primary-400';
const label = 'micro mb-1 block';

function IconButton({
  label: tip,
  onClick,
  type = 'button',
  danger,
  children,
}: {
  label: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type={type}
          onClick={onClick}
          aria-label={tip}
          className={`grid size-7 place-items-center rounded-md border border-base-300 text-front-300 transition-colors hover:text-front-100 ${
            danger ? 'hover:border-danger/50 hover:text-danger' : 'hover:border-primary-400'
          }`}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{tip}</TooltipContent>
    </Tooltip>
  );
}

/* -------------------------------- account -------------------------------- */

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
          {pending ? <Spinner /> : <IconPlugConnected size={12} />}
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

function AccountPanel({ account }: { account: Account }) {
  const [confirming, setConfirming] = useState(false);

  if (!account) {
    return (
      <section className="rounded-lg border border-base-300">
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
    <section className="rounded-lg border border-base-300">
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

/* -------------------------------- addresses ------------------------------ */

function AddressForm({ editing, onDone }: { editing: AddressRow | null; onDone: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAddress, emptyForm);

  return (
    <form action={action} className="rounded-lg border border-base-300 bg-base-200 p-3">
      <input type="hidden" name="id" value={editing?.id ?? ''} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className={label} htmlFor="ad-label">
            Label
          </label>
          <input
            id="ad-label"
            name="label"
            defaultValue={editing?.label ?? ''}
            placeholder="Warehouse A"
            className={input}
          />
        </div>
        <div>
          <label className={label} htmlFor="ad-name">
            Recipient
          </label>
          <input id="ad-name" name="name" required defaultValue={editing?.name ?? ''} className={input} />
        </div>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="ad-street">
            Street
          </label>
          <input id="ad-street" name="street" required defaultValue={editing?.street ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ad-apt">
            Apt / suite
          </label>
          <input id="ad-apt" name="apt" defaultValue={editing?.apt ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ad-city">
            City
          </label>
          <input id="ad-city" name="city" required defaultValue={editing?.city ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ad-region">
            State / region
          </label>
          <input id="ad-region" name="region" defaultValue={editing?.region ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ad-postal">
            Postal code
          </label>
          <input id="ad-postal" name="postalCode" defaultValue={editing?.postalCode ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ad-phone">
            Phone
          </label>
          <input id="ad-phone" name="phone" defaultValue={editing?.phone ?? ''} className={input} />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-[11px] text-front-200">
          <input
            type="checkbox"
            name="isDefault"
            defaultChecked={editing?.isDefault ?? false}
            className="size-3.5 accent-[var(--primary-500)]"
          />
          Use as default address
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md border border-primary-500 bg-primary-500 px-3 py-1.5 text-[11px] uppercase tracking-[0.09em] text-primary-foreground hover:bg-primary-600 disabled:opacity-60"
        >
          {pending ? <Spinner /> : null}
          {pending ? 'saving' : editing ? 'update address' : 'add address'}
        </button>
        {editing ? (
          <button type="button" onClick={onDone} className="text-[11px] text-front-300 hover:text-front-100">
            cancel
          </button>
        ) : null}
        {state.message ? (
          <span className={`text-[11px] ${state.ok ? 'text-success' : 'text-danger'}`}>{state.message}</span>
        ) : null}
      </div>
    </form>
  );
}

/* --------------------------------- panels -------------------------------- */

export function SettingsPanels({ account, addresses }: { account: Account; addresses: AddressRow[] }) {
  const [editingAddress, setEditingAddress] = useState<AddressRow | null>(null);
  const [addingAddress, setAddingAddress] = useState(false);

  return (
    <div className="space-y-6">
      <AccountPanel account={account} />

      <section className="rounded-lg border border-base-300">
        <header className="flex items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <IconMapPin size={16} className="text-front-300" />
            <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Addresses</h2>
            <span className="tabular text-[11px] text-front-300">({addresses.length})</span>
          </div>
          {!addingAddress ? (
            <button
              type="button"
              onClick={() => {
                setEditingAddress(null);
                setAddingAddress(true);
              }}
              className="flex items-center gap-1.5 rounded-md border border-base-300 px-2 py-1 text-[11px] text-front-200 hover:border-primary-400 hover:text-front-100"
            >
              <IconPlus size={12} /> Add
            </button>
          ) : null}
        </header>

        <div className="divide-y divide-base-300/70">
          {addresses.length === 0 && !addingAddress ? (
            <p className="px-4 py-6 text-center text-[12px] text-front-300">No saved address yet.</p>
          ) : null}

          {addresses.map((a) => (
            <div key={a.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2 text-[12px]">
              <div className="min-w-[180px]">
                <p className="text-front-100">
                  {a.label ? <span className="text-front-300">{a.label} · </span> : null}
                  {a.name}
                </p>
                <p className="text-[11px] text-front-200">
                  {a.street}
                  {a.apt ? `, ${a.apt}` : ''}
                </p>
              </div>
              <p className="text-[11px] text-front-300">
                {a.city}
                {a.region ? `, ${a.region}` : ''} {a.postalCode ?? ''}
              </p>
              <p className="tabular text-[11px] text-front-300">{a.phone ?? ''}</p>
              {a.isDefault ? (
                <span className="rounded border border-primary-400/40 bg-primary-100 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] text-primary-700">
                  default
                </span>
              ) : null}

              <div className="ml-auto flex items-center gap-1.5">
                {!a.isDefault ? (
                  <form action={makeDefaultAddress}>
                    <input type="hidden" name="id" value={a.id} />
                    <IconButton label="Make default" type="submit">
                      <IconStar size={13} />
                    </IconButton>
                  </form>
                ) : (
                  <span className="grid size-7 place-items-center text-primary-500">
                    <IconStarFilled size={13} />
                  </span>
                )}
                <IconButton
                  label="Edit address"
                  onClick={() => {
                    setAddingAddress(false);
                    setEditingAddress(a);
                  }}
                >
                  <IconPencil size={13} />
                </IconButton>
                <form action={removeAddress}>
                  <input type="hidden" name="id" value={a.id} />
                  <IconButton label="Delete address" type="submit" danger>
                    <IconTrash size={13} />
                  </IconButton>
                </form>
              </div>
            </div>
          ))}
        </div>

        {addingAddress || editingAddress ? (
          <div className="border-t border-base-300 p-3">
            <AddressForm
              editing={editingAddress}
              onDone={() => {
                setEditingAddress(null);
                setAddingAddress(false);
              }}
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
