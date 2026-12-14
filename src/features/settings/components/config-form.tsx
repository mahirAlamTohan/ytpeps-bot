'use client';

import { useActionState } from 'react';
import { IconDeviceFloppy, IconWorld, IconBulb } from '@tabler/icons-react';
import { emptyForm, type FormState } from '@/features/settings/server/state';
import { saveConfig } from '@/features/settings/server/actions';
import { SETTING_GROUPS } from '@/features/settings/schema';
import { Spinner } from '@/components/ui/spinner';

const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  store: IconWorld,
  order: IconBulb,
};

const input =
  'w-full rounded-md border border-base-300 bg-base-100 px-2.5 py-1.5 text-[12px] text-front-100 outline-none transition-colors placeholder:text-front-300/70 focus:border-primary-400';

export function ConfigForm({ values }: { values: Record<string, string> }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveConfig, emptyForm);

  return (
    <form action={action} className="space-y-4">
      {SETTING_GROUPS.map((group) => {
        const Icon = ICONS[group.id] ?? IconWorld;
        return (
          <section id={group.id} key={group.id} className="scroll-mt-24 rounded-xl border border-base-300">
            <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-base-300 bg-base-200 px-4 py-2.5">
              <Icon size={16} className="text-front-300" />
              <h2 className="text-[12px] uppercase tracking-[0.09em] text-front-200">{group.title}</h2>
              <span className="w-full text-[11px] text-front-300 sm:ml-auto sm:w-auto sm:text-right">{group.description}</span>
            </header>

            <div className="grid gap-3 p-3 sm:grid-cols-2">
              {group.fields.map((field) => (
                <div key={field.key} className={field.multiline ? 'sm:col-span-2' : ''}>
                  <label className="micro mb-1 block" htmlFor={field.key}>
                    {field.label}
                  </label>
                  {field.multiline ? (
                    <textarea
                      id={field.key}
                      name={field.key}
                      defaultValue={values[field.key] ?? ''}
                      rows={9}
                      spellCheck={false}
                      placeholder={field.placeholder}
                      className={`${input} min-h-[180px] resize-y font-mono leading-6`}
                    />
                  ) : (
                    <input
                      id={field.key}
                      name={field.key}
                      type="text"
                      defaultValue={values[field.key] ?? ''}
                      placeholder={field.placeholder}
                      className={input}
                      autoComplete="off"
                    />
                  )}
                  <p className="mt-1 text-[10px] text-front-300">{field.help}</p>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="flex items-center gap-2 whitespace-nowrap rounded-md border border-primary-500 bg-primary-500 px-4 py-2 text-[11px] uppercase tracking-[0.09em] text-primary-foreground transition-colors hover:bg-primary-600 disabled:opacity-60"
        >
          {pending ? <Spinner size={14} /> : <IconDeviceFloppy size={14} />}
          {pending ? 'saving' : 'save configuration'}
        </button>
        {state.message ? (
          <span className={`text-[11px] ${state.ok ? 'text-success' : 'text-danger'}`}>{state.message}</span>
        ) : null}
        <span className="ml-auto text-[11px] text-front-300">Schedules and job switches live below this form.</span>
      </div>
    </form>
  );
}
