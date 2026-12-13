/**
 * Pure configuration schema — no database, no node built-ins, so both the
 * server (lib/settings.ts) and the client form can import it.
 *
 * DEFAULTS is the whitelist of keys the settings table may hold; anything not
 * listed here is ignored on save.
 */

const DEFAULT_EXAMPLE = `Name : Gus Tarrant
Address :4322 McGinn Drive
City:Little River
State:SC
Postal code:29566
country: USA
phone no: +1 7604094153

Order

  TSM10  x 2 KIT
  RT30  x 5 KIT
  RT10 x  2 KIT
  TR20  x 2KIT`;

export const DEFAULTS: Record<string, string> = {
  // store connection
  'ytpeps.baseUrl': 'https://ytpeps.com',
  'ytpeps.apiBase': '/api/v1/customer',
  // order desk
  'order.exampleText': DEFAULT_EXAMPLE,
  'order.freightFee': '85',
  'order.freeShippingAt': '600.01',
  // cron — edited in Settings → Schedules, not in this form
  'cron.syncMinutes': '60',
  'cron.pruneMinutes': '1440',
  'cron.retentionDays': '30',
  'cron.syncEnabled': '1',
  'cron.pruneEnabled': '1',
  // security
  'auth.loginPerMinute': '10',
};

type SettingField = {
  key: string;
  label: string;
  placeholder: string;
  help: string;
  multiline?: boolean;
};

export type SettingGroup = {
  id: 'store' | 'order' | 'security';
  title: string;
  description: string;
  fields: SettingField[];
};

/** The groups rendered in the settings form. Schedules sit below it. */
export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: 'store',
    title: 'Store connection',
    description: 'Where orders are placed. The login itself lives under Store account, further down.',
    fields: [
      {
        key: 'ytpeps.baseUrl',
        label: 'Store URL',
        placeholder: 'https://ytpeps.com',
        help: 'Scheme + host, no trailing slash.',
      },
      {
        key: 'ytpeps.apiBase',
        label: 'API path',
        placeholder: '/api/v1/customer',
        help: 'Prefix every customer endpoint is built from.',
      },
    ],
  },
  {
    id: 'order',
    title: 'Order desk',
    description: 'Freight rules and the sample paste on the Make order page.',
    fields: [
      {
        key: 'order.freightFee',
        label: 'Freight fee',
        placeholder: '85',
        help: 'Charged when the subtotal is below the threshold.',
      },
      {
        key: 'order.freeShippingAt',
        label: 'Free freight from',
        placeholder: '600.01',
        help: 'Subtotal at or above this ships free.',
      },
      {
        key: 'order.exampleText',
        label: 'Example paste',
        placeholder: DEFAULT_EXAMPLE,
        help: 'Loaded by the Example button and shown as the placeholder.',
        multiline: true,
      },
    ],
  },
  {
    id: 'security',
    title: 'Security',
    description: 'How hard the front door is to knock on.',
    fields: [
      {
        key: 'auth.loginPerMinute',
        label: 'Login attempts per minute',
        placeholder: '10',
        help: 'Per address, before the gate asks you to wait. 1–100.',
      },
    ],
  },
];
