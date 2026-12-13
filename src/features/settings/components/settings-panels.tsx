import { AccountPanel, type Account } from '@/features/settings/components/account-panel';
import { AddressBook, type AddressRow } from '@/features/settings/components/address-book';

/** The two panels under the settings forms: the store login and the address book. */
export function SettingsPanels({ account, addresses }: { account: Account; addresses: AddressRow[] }) {
  return (
    <div className="space-y-6">
      <AccountPanel account={account} />
      <AddressBook addresses={addresses} />
    </div>
  );
}
