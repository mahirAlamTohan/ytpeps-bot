'use client';

import { useActionState, useEffect, useState } from 'react';
import {
  IconUserCircle,
  IconMapPin,
  IconPencil,
  IconTrash,
  IconStar,
  IconStarFilled,
  IconPlus,
  IconX,
  IconLock,
} from '@tabler/icons-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { emptyForm, type FormState } from '@/app/settings/state';
import { Spinner } from '@/components/spinner';
import {
  makeDefaultAddress,
  makeDefaultProfile,
  removeAddress,
  removeProfile,
  saveAddress,
  saveProfile,
} from '@/app/settings/actions';

type ProfileRow = {
  id: number;
  label: string;
  emailMasked: string;
  isDefault: boolean;
  lastUsedAt: string | null;
};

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

/* -------------------------------- profiles ------------------------------- */

function ProfileForm({ editing, onDone }: { editing: ProfileRow | null; onDone: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveProfile, emptyForm);

  // Close the editor once the action reports success.
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);

  return (
    <form action={action} className="rounded-lg border border-base-300 bg-base-200 p-3">
      <input type="hidden" name="id" value={editing?.id ?? ''} />
      <div className="grid gap-2 sm:grid-cols-3">
        <div>
          <label className={label} htmlFor="p-label">
            Label
          </label>
          <input
            id="p-label"
            name="label"
            defaultValue={editing?.label ?? ''}
            placeholder="Spyder Buys"
            className={input}
          />
        </div>
        <div>
          <label className={label} htmlFor="p-email">
            Store email
          </label>
          <input
            id="p-email"
            name="email"
            type="email"
            defaultValue=""
            placeholder={editing ? 'leave blank to keep' : 'you@example.com'}
            className={input}
          />
        </div>
        <div>
          <label className={label} htmlFor="p-pass">
            Password
          </label>
          <input
            id="p-pass"
            name="password"
            type="password"
            placeholder={editing ? 'leave blank to keep' : 'store password'}
            className={input}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md border border-primary-500 bg-primary-500 px-3 py-1.5 text-[11px] uppercase tracking-[0.09em] text-primary-foreground hover:bg-primary-600 disabled:opacity-60"
        >
          {pending ? <Spinner /> : null}
          {pending ? 'saving' : editing ? 'update profile' : 'add profile'}
        </button>
        {editing ? (
          <button type="button" onClick={onDone} className="text-[11px] text-front-300 hover:text-front-100">
            cancel
          </button>
        ) : null}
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

/* -------------------------------- addresses ------------------------------ */

function AddressForm({ editing, onDone }: { editing: AddressRow | null; onDone: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAddress, emptyForm);

  return (
    <form action={action} className="rounded-lg border border-base-300 bg-base-200 p-3">
      <input type="hidden" name="id" value={editing?.id ?? ''} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className={label} htmlFor="a-label">
            Label
          </label>
          <input
            id="a-label"
            name="label"
            defaultValue={editing?.label ?? ''}
            placeholder="Warehouse A"
            className={input}
          />
        </div>
        <div>
          <label className={label} htmlFor="a-name">
            Recipient
          </label>
          <input id="a-name" name="name" required defaultValue={editing?.name ?? ''} className={input} />
        </div>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="a-street">
            Street
          </label>
          <input id="a-street" name="street" required defaultValue={editing?.street ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="a-apt">
            Apt / suite
          </label>
          <input id="a-apt" name="apt" defaultValue={editing?.apt ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="a-city">
            City
          </label>
          <input id="a-city" name="city" required defaultValue={editing?.city ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="a-region">
            State / region
          </label>
          <input id="a-region" name="region" defaultValue={editing?.region ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="a-postal">
            Postal code
          </label>
          <input id="a-postal" name="postalCode" defaultValue={editing?.postalCode ?? ''} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="a-phone">
            Phone
          </label>
          <input id="a-phone" name="phone" defaultValue={editing?.phone ?? ''} className={input} />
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

export function SettingsPanels({ profiles, addresses }: { profiles: ProfileRow[]; addresses: AddressRow[] }) {
  const [editingProfile, setEditingProfile] = useState<ProfileRow | null>(null);
  const [editingAddress, setEditingAddress] = useState<AddressRow | null>(null);
  const [addingProfile, setAddingProfile] = useState(profiles.length === 0);
  const [addingAddress, setAddingAddress] = useState(false);

  return (
    <div className="space-y-6">
      {/* profiles */}
      <section className="rounded-lg border border-base-300">
        <header className="flex items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <IconUserCircle size={16} className="text-front-300" />
            <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Store profiles</h2>
            <span className="tabular text-[11px] text-front-300">{profiles.length}</span>
          </div>
          {!addingProfile ? (
            <button
              type="button"
              onClick={() => {
                setEditingProfile(null);
                setAddingProfile(true);
              }}
              className="flex items-center gap-1.5 rounded-md border border-base-300 px-2 py-1 text-[11px] text-front-200 hover:border-primary-400 hover:text-front-100"
            >
              <IconPlus size={12} /> Add
            </button>
          ) : null}
        </header>

        <div className="divide-y divide-base-300/70">
          {profiles.length === 0 && !addingProfile ? (
            <p className="px-4 py-6 text-center text-[12px] text-front-300">No store profile yet.</p>
          ) : null}

          {profiles.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
              <span className="text-[12px] text-front-100">{p.label}</span>
              <span className="text-[11px] text-front-300">{p.emailMasked}</span>
              {p.isDefault ? (
                <span className="rounded border border-primary-400/40 bg-primary-100 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] text-primary-700">
                  default
                </span>
              ) : null}
              {p.lastUsedAt ? (
                <span className="text-[10px] text-front-300">used {p.lastUsedAt.slice(0, 10)}</span>
              ) : null}

              <div className="ml-auto flex items-center gap-1.5">
                {!p.isDefault ? (
                  <form action={makeDefaultProfile}>
                    <input type="hidden" name="id" value={p.id} />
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
                  label="Edit profile"
                  onClick={() => {
                    setAddingProfile(false);
                    setEditingProfile(p);
                  }}
                >
                  <IconPencil size={13} />
                </IconButton>
                <form action={removeProfile}>
                  <input type="hidden" name="id" value={p.id} />
                  <IconButton label="Delete profile" type="submit" danger>
                    <IconTrash size={13} />
                  </IconButton>
                </form>
              </div>
            </div>
          ))}
        </div>

        {addingProfile || editingProfile ? (
          <div className="border-t border-base-300 p-3">
            <ProfileForm
              editing={editingProfile}
              onDone={() => {
                setEditingProfile(null);
                setAddingProfile(false);
              }}
            />
          </div>
        ) : null}
      </section>

      {/* addresses */}
      <section className="rounded-lg border border-base-300">
        <header className="flex items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <IconMapPin size={16} className="text-front-300" />
            <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">Addresses</h2>
            <span className="tabular text-[11px] text-front-300">{addresses.length}</span>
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

      <p className="flex items-center gap-2 text-[11px] text-front-300">
        <IconX size={12} className="opacity-0" />
        Passwords are sealed with AES-256-GCM using CREDENTIALS_KEY before they touch the database, and are only
        decrypted in the server action that logs in.
      </p>
    </div>
  );
}
