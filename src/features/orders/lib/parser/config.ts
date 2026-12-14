/**
 * The parser's vocabulary, in one place.
 *
 * Both the parser (what it accepts) and the rule book on the Make order screen
 * (what it tells the operator) read from this file. Before this, the aliases
 * lived twice — `KEY_ALIASES` in the parser and `ADDRESS_KEYS` in the UI — and
 * drifted apart.
 */

export type AddressFieldId = 'name' | 'street' | 'apt' | 'city' | 'region' | 'postalCode' | 'country' | 'phone';

export type AddressFieldConfig = {
  id: AddressFieldId;
  /** Short human label used in the UI and in warnings. */
  label: string;
  /** "You're missing …" hint. */
  hint: string;
  /** Example line shown when the field is missing. */
  example: string;
  required: boolean;
  /** Accepted left-hand labels. Compared after normalisation (lowercase, a–z 0–9 only). */
  aliases: readonly string[];
};

/** `Phone No:` / `phone-no` / `PHONE_NO` → `phoneno`. */
function normaliseKey(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export const ADDRESS_FIELDS: readonly AddressFieldConfig[] = [
  {
    id: 'name',
    label: 'name',
    hint: 'the customer name',
    example: 'Name : Gus Tarrant',
    required: true,
    aliases: [
      'name',
      'full name',
      'fullname',
      'customer name',
      'customer full name',
      'customer',
      'recipient',
      'recipient name',
      'receiver',
      'receiver name',
      'ship to',
      'shipto',
      'ship to name',
      'to',
      'to name',
      'buyer',
      'buyer name',
      'order for',
      'for',
      'attn',
      'attention',
      'consignee',
      'deliver to',
      'client',
      'client name',
      'patient',
      'patient name',
      'contact person',
      'contact name',
      'person',
    ],
  },
  {
    id: 'street',
    label: 'address',
    hint: 'the street address',
    example: 'Address : 4322 McGinn Drive',
    required: true,
    aliases: [
      'address',
      'addr',
      'add',
      'address 1',
      'street',
      'street name',
      'street address',
      'address line 1',
      'address line',
      'addressline',
      'addressline1',
      'address line1',
      'address1',
      'line 1',
      'line1',
      'house',
      'house no',
      'house number',
      'house name',
      'building',
      'building name',
      'road',
      'road name',
      'residence',
      'home address',
      'delivery address',
      'shipping address',
      'block',
    ],
  },
  {
    id: 'apt',
    label: 'apt',
    hint: 'the apartment/unit',
    example: 'Apt : Unit 4B',
    required: false,
    aliases: [
      'apt',
      'apt no',
      'apt number',
      'apartment',
      'apartment no',
      'apartment number',
      'appartment',
      'flat',
      'flat no',
      'flat number',
      'suite',
      'suite no',
      'suite number',
      'unit',
      'unit no',
      'unit number',
      'floor',
      'level',
      'room',
      'door',
      'door no',
      'bldg',
      'building no',
      'address line 2',
      'addressline2',
      'address line2',
      'address2',
      'line 2',
      'line2',
      'care of',
      'c/o',
    ],
  },
  {
    id: 'city',
    label: 'city',
    hint: 'the city',
    example: 'City : Little River',
    required: true,
    aliases: ['city', 'city name', 'town', 'town name', 'suburb', 'district', 'locality', 'area', 'municipality', 'village'],
  },
  {
    id: 'region',
    label: 'state',
    hint: 'the state/province',
    example: 'State : SC',
    required: false,
    aliases: [
      'state',
      'state province',
      'state region',
      'province',
      'region',
      'county',
      'emirate',
      'governorate',
      'prefecture',
      'territory',
    ],
  },
  {
    id: 'postalCode',
    label: 'postal code',
    hint: 'the postal code',
    example: 'Postal code : 29566',
    required: true,
    aliases: [
      'postal',
      'postal code',
      'postalcode',
      'post code',
      'postcode',
      'postcode zip',
      'zip',
      'zip code',
      'zipcode',
      'zip postal',
      'pin',
      'pin code',
      'pincode',
      'pin no',
      'pin number',
    ],
  },
  {
    id: 'country',
    label: 'country',
    hint: 'the country',
    example: 'country : USA',
    required: false,
    aliases: ['country', 'country name', 'nation'],
  },
  {
    id: 'phone',
    label: 'phone',
    hint: 'a phone number',
    example: 'phone no: +1 7604094153',
    required: true,
    aliases: [
      'phone',
      'phone no',
      'phone number',
      'phone num',
      'tel',
      'tel no',
      'tel number',
      'telephone',
      'telephone no',
      'telephone number',
      'mobile',
      'mobile no',
      'mobile number',
      'mob',
      'mob no',
      'cell',
      'cell no',
      'cell number',
      'cellphone',
      'cell phone',
      'whatsapp',
      'whatsapp no',
      'whatsapp number',
      'contact',
      'contact no',
      'contact number',
      'contact phone',
      'handphone',
      'landline',
      'ph',
      'ph no',
      'phn',
      'sms',
    ],
  },
];

function buildAliasMap(): ReadonlyMap<string, AddressFieldId> {
  const map = new Map<string, AddressFieldId>();
  for (const field of ADDRESS_FIELDS) {
    for (const alias of field.aliases) {
      const key = normaliseKey(alias);
      const owner = map.get(key);
      // Two fields claiming one label would make parsing depend on array order.
      if (owner && owner !== field.id) {
        throw new Error(`parser config: "${alias}" is claimed by both ${owner} and ${field.id}`);
      }
      map.set(key, field.id);
    }
  }
  return map;
}

const ALIAS_TO_FIELD = buildAliasMap();

export function fieldForLabel(label: string): AddressFieldId | undefined {
  return ALIAS_TO_FIELD.get(normaliseKey(label));
}

export const REQUIRED_ADDRESS_FIELDS: readonly AddressFieldId[] = ADDRESS_FIELDS.filter((f) => f.required).map(
  (f) => f.id,
);

/** The human list shown when an unknown label is ignored. */
export const ADDRESS_FIELD_LABELS: readonly string[] = ADDRESS_FIELDS.map((f) => f.label);

/** Words between a quantity and an identifier ("10 KIT", "4 pcs"). */
export const UNIT_WORDS: ReadonlySet<string> = new Set([
  'kit',
  'kits',
  'pcs',
  'pc',
  'unit',
  'units',
  'box',
  'boxes',
  'vial',
  'vials',
  'pack',
  'packs',
  'bottle',
  'bottles',
  'qty',
  'quantity',
  'x',
  'by',
  '-',
  '–',
  '—',
  '*',
  '@',
]);

/** A whole token that is only a separator: `x`, `×`, `-`, `…`. */
export const SEPARATOR_PATTERN = /^(?:[-–—_.:=+*@/]+|x|×|by)$/i;

/** Quantity suffix glued to the number: "2kits", "4pcs". */
export const QTY_SUFFIX_PATTERN = /(kits?|pcs?|units?|boxes?|vials?|packs?|bottles?)$/i;

/** Standalone line that starts the order block: `Order`, `ORDER:`, `Order —`. */
export const ORDER_KEYWORD_LINE = /^order[\s:.\-–—]*$/i;

/** Items that start on the keyword line itself: `Order: TSM10 x 2, RT30 x 5`. */
export const ORDER_KEYWORD_INLINE = /^order\s*[:：]\s*(.+)$/i;
