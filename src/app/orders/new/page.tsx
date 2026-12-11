export const dynamic = 'force-dynamic';

import { db } from '@/lib/db';
import { addresses, products } from '@/lib/db/schema';
import { listProfiles } from '@/lib/profiles';
import { freightRules, getSetting } from '@/lib/settings';
import { BulkOrderForm } from '@/components/bulk-order-form';

export default function NewOrderPage() {
  const catalogue = db
    .select({ id: products.id, sku: products.sku, name: products.name, price: products.price, stock: products.stock })
    .from(products)
    .all();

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

  const profiles = listProfiles();
  const demo = process.env.DEMO_MODE !== 'false';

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
        <span className="tabular text-[11px] text-front-300">{catalogue.length} SKU loaded</span>
      </div>

      <BulkOrderForm
        catalogue={catalogue}
        profiles={profiles}
        addressBook={addressBook}
        demo={demo}
        ordersEnabled={process.env.ALLOW_ORDERS === 'true'}
        exampleText={getSetting('order.exampleText')}
        freight={freightRules()}
      />
    </main>
  );
}
