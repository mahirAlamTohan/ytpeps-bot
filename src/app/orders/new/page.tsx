export const dynamic = 'force-dynamic';

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { addresses, products } from '@/lib/db/schema';
import { profileView } from '@/features/store/server/profiles';
import { freightRules, getSetting } from '@/features/settings/server/settings';
import { BulkOrderForm } from '@/features/orders/components/bulk-order-form';

export default function NewOrderPage() {
  const catalogue = db
    .select({ id: products.id, sku: products.sku, name: products.name, price: products.price, stock: products.stock })
    .from(products)
    .where(eq(products.available, 1))
    .all();

  const retired = db
    .select({ sku: products.sku })
    .from(products)
    .where(eq(products.available, 0))
    .all()
    .map((r) => r.sku);

  const addressBook = db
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

  const account = profileView();
  const accountProp = account ? { label: account.label, emailMasked: account.emailMasked } : null;
  // In development the built-in fallback key still opens the row, so this only
  // warns where it will actually fail.
  const credentialsMissing = process.env.NODE_ENV === 'production' && !process.env.CREDENTIALS_KEY;

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Make order</h1>
          <p className="mt-1 text-[12px] text-front-200">
            Paste the address block, then the word Order, then the lines. The right panel is exactly what the server
            will execute.
          </p>
        </div>
        <span className="tabular text-[11px] text-front-300">{catalogue.length} products in catalogue</span>
      </div>

      {credentialsMissing ? (
        <p className="mb-4 rounded-md border border-danger/40 bg-danger/[0.06] px-3 py-2 text-[12px] text-front-200">
          <span className="text-danger">CREDENTIALS_KEY is not set.</span> Live orders cannot read the saved store
          password until it is, so quoting will fail. Set it in <code>.env</code> and restart — then reconnect the store
          account in Settings.
        </p>
      ) : null}

      <BulkOrderForm
        catalogue={catalogue}
        retired={retired}
        account={accountProp}
        addressBook={addressBook}
        ordersEnabled={process.env.ALLOW_ORDERS === 'true'}
        exampleText={getSetting('order.exampleText')}
        freight={freightRules()}
      />
    </main>
  );
}
