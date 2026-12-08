export const dynamic = 'force-dynamic';

import { db } from '@/lib/db';
import { addresses } from '@/lib/db/schema';
import { listProfiles } from '@/lib/profiles';
import { getSettingsForUi, lastSavedAt } from '@/lib/settings';
import { SettingsPanels } from '@/components/settings-panels';
import { ConfigForm } from '@/components/config-form';

export default function SettingsPage() {
  const savedAt = lastSavedAt();
  const profiles = listProfiles().map((p) => ({
    id: p.id,
    label: p.label,
    emailMasked: p.emailMasked,
    isDefault: p.isDefault,
    lastUsedAt: p.lastUsedAt,
  }));

  const addressRows = db
    .select({
      id: addresses.id,
      label: addresses.label,
      name: addresses.name,
      street: addresses.street,
      apt: addresses.apt,
      city: addresses.city,
      region: addresses.region,
      postalCode: addresses.postalCode,
      phone: addresses.phone,
      isDefault: addresses.isDefault,
    })
    .from(addresses)
    .all();

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-6">
      <div className="mb-5">
        <h1 className="text-[20px] font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-[12px] text-front-200">
          Store connection, freight rules and the example paste all live in the database — no redeploy needed. Below
          that: the store logins you order as, and the address book you order to.
        </p>
        <p className="mt-1 text-[11px] text-front-300">
          {savedAt ? `Last saved ${new Date(savedAt).toLocaleString()}` : 'Nothing saved yet'}
        </p>
      </div>

      <div className="space-y-8">
        <ConfigForm values={getSettingsForUi()} />
        <SettingsPanels profiles={profiles} addresses={addressRows} />
      </div>
    </main>
  );
}
