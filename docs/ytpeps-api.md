# YTPEPS customer API — reverse-engineered from the live app

Captured 2026-12-08 against https://ytpeps.com with the demo customer account
(spiderbuys@proton.me). Everything below was observed in real traffic from the
browser, not guessed, except the two items marked **UNVERIFIED**.

## Shape of the app

- Vite + React SPA, one bundle `/assets/index-<hash>.js`, behind Cloudflare.
- Auth is a **Bearer JWT in a header**, not cookies (`Set-Cookie` never appears;
  `Network.getCookies` returns an empty list).
- Token lives in `localStorage["dailyactivity.customer.token"]`, issued with
  `expiresAt` roughly 30 days out.
- All endpoints are same-origin under `/api/v1/customer`.
- Native `confirm()` dialogs gate the destructive UI actions (cancel order,
  delete address). The API itself has no such gate.

## Auth

```
POST /api/v1/customer/auth/login
{ "email": "...", "password": "..." }
→ 200 {
    "accessToken": "eyJ...",                 // JWT, ~30 day expiry
    "expiresAt": "2027-01-07T10:40:02Z",
    "merchant": { "id":1, "code":"DEFAULT", "name":"默认商户",
                  "whatsappNumber":"85265065690" },
    "customer": { "id":4319, "userCode":"ACX", "name":"Spyder Buys",
                  "email":"...", "active":true }
  }
```

Every later call sends `Authorization: Bearer <accessToken>` and
`accept: application/json`. Missing/expired token → `401`
`{"code":"UNAUTHORIZED","message":"Authentication is required."}`.

No 2FA, no CSRF token, no cookie refresh flow observed.

## Endpoints used by the customer app

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/me` | – | `{userType, merchant, customer}` |
| GET | `/categories` | – | `[{id, name}]` × 8 |
| GET | `/products` | – | `[product]` × 144 |
| GET | `/cart` | – | `{items[], subtotal, shippingFee, shippingConfigured, shippingSaving, total}` |
| PUT | `/cart/items/{productId}` | `{"quantity": n}` | full cart |
| DELETE | `/cart/items/{productId}` | – | empty 200 |
| GET | `/addresses` | – | `[{id, name, street, apt, city, region, postalCode, phone, isDefault}]` |
| POST | `/addresses` | address fields + `isDefault` | `{"id": 186}` |
| PUT | `/addresses/{id}` | same address fields | empty 200 |
| DELETE | `/addresses/{id}` | – | empty 200 |
| POST | `/order-quotes` | `{addressId, cartItems:[{productId,quantity}]}` | `{quoteToken, items[], subtotal, shippingFee, shippingSaving, total, address}` |
| POST | `/orders` | `{quoteToken, buyerNote}` | full order object |
| GET | `/orders?page=1` | – | `{items:[order], …}` |
| GET | `/orders/summary` | – | `{received, completed, transit, payableTotal, payableOrders, pending, allOrders, pendingShip, cancelled}` |
| POST | `/orders/{id}/cancel` | `{reason, expectedUpdatedAt}` | order with `status:"cancelled"` |
| GET | `/payment-channels` | – | `[{id, name, currencyCode, network, receivingAddress, instructions, qrFileUuid, active, sortNo}]` |
| GET | `/files/{fileUuid}/signed-url` | – | `{"url": "/api/v1/files/<uuid>/content?expires=…&signature=…"}` |

**UNVERIFIED**: the payment-verification submit (UI button "Verify payment",
field "Transaction ID / Tx hash"). We stopped at the payment step, so the path
was never observed. Most likely a `POST /orders/{id}/payments` — confirm before
building against it.

## Product object

```json
{ "id": 2, "categoryId": 1, "category": "GLP-1 & Metabolic",
  "sku": "TR10", "name": "Tirzepatide 10mg", "description": "",
  "price": 34.0, "stock": 9945,
  "coas": [{ "name": "TR10", "fileUuid": "76da…", "lot": "", "testDate": "2026-09-14" }],
  "quantityPrices": [{ "minQuantity": 1, "maxQuantity": 19, "unitPrice": 34.0 },
                     { "minQuantity": 20, "maxQuantity": 49, "unitPrice": 34.0 },
                     { "minQuantity": 50, "maxQuantity": 99, "unitPrice": 34.0 },
                     { "minQuantity": 100, "maxQuantity": 249, "unitPrice": 34.0 },
                     { "minQuantity": 250, "maxQuantity": null, "unitPrice": 34.0 }] }
```

Catalogue facts as of the capture (`data/products.json`):

- 144 products, 8 categories (GLP-1 26, Blend 26, Water & Other 21, Repair 17,
  Cellular 16, Cognitive 15, Growth Hormone 14, Hormonal 9).
- Prices $10.00 – $310.00 per kit.
- 18 SKUs are at `stock: 0` (5AD, 10AD, DR5, 10AM, GTT600, GTT1200, LC216, HX5,
  Lemon Bottle, TESA, 332, PE22-28, LC526, PE22‑28, BBC, BBK, LIPO-NAD, RA20).
- **No product actually discounts by quantity** — every tier carries the same
  `unitPrice` as `price`. The 5-tier table in the UI is currently decorative.

## Managing addresses and orders

Addresses — full CRUD, no quirks:

```
POST   /addresses            {name, street, apt, city, region, postalCode, phone, isDefault}
                             → {"id": 187}
PUT    /addresses/187        same field set (send the whole object, not a patch) → 200, empty body
DELETE /addresses/187        → 200, empty body
GET    /addresses            → the book, 10 records in the demo account
```

There is **no country field**. The address model is US-shaped (`region` = state,
`postalCode` free text) and the country never appears in any response, so a bot
that is handed a country has nowhere to put it.

Orders — created, never deleted:

```
POST  /order-quotes → POST /orders        create (see flow above)
POST  /orders/{id}/cancel                 the only "remove"; sets status cancelled
GET   /orders?page=1                      read one page (10 per page)
GET   /orders/summary                     counters
```

A cancelled order stays in the history forever (`status: "cancelled"`,
`cancelledAt` set, `remainingAmount: 0`). Nothing in the customer API deletes an
order, and the UI offers no delete — only Cancel, which disappears once the
order is paid or shipped. Orders with `status: pending` + `paymentStatus:
unpaid` are the cancellable ones.

## The order flow, exactly as the site does it

```
POST /order-quotes   {addressId: 186,
                      cartItems: [{productId:2,quantity:1}, …]}
   → {quoteToken: "eyJ…519 chars", items, subtotal, shippingFee,
      shippingSaving:{thresholdAmount:600.01, additionalAmount:400.01,
                      currentFee:85, nextFee:0, savingAmount:85},
      total, address}

POST /orders         {quoteToken: "eyJ…", buyerNote: ""}
   → {id:258, orderNo:"YT12086957", status:"pending", paymentStatus:"unpaid",
      subtotal:200, shippingFee:85, discountAmount:0, grossTotal:285,
      total:285, paidAmount:0, remainingAmount:285, createdAt:"…",
      cancelledAt:null, recipientName:"Demo Bot Test",
      fulfillmentSummary:{…}, items:[{productId, sku, name, quantity,
      unitPrice, lineTotal, quantityPrices, orderItemId, productType}]}
```

Then the cart is emptied server-side (the next `GET /cart` is `items: []`).

Payment is crypto-only, four channels: TRC10/TRC20 (TRON, recommended), ERC20,
BTC/BRC20, Solana. Each channel object carries its own `receivingAddress`; the
QR is a stored file fetched through `/files/{uuid}/signed-url`.

Cancellation:

```
GET  /orders?page=1        → find the order, keep its `updatedAt`
POST /orders/{id}/cancel   {reason: "Cancelled from customer order desk",
                            expectedUpdatedAt: "2026-12-08T10:37:46.331532Z"}
```

`expectedUpdatedAt` is an optimistic-concurrency guard: cancel fails if the
order moved since you read it. Re-read and retry.

## Gotchas that matter for a bot

1. **`PUT /cart/items/{id}` is absolute, not incremental.** `{"quantity":1}`
   sets the line to 1. Sending 2 twice leaves 2, not 4. Quantity 0 is rejected
   with 400 — remove lines with `DELETE`.
2. **Cart is server-side and per-customer.** It survives reloads; a bot must
   clear stale lines (`GET /cart`, then `DELETE` each) before seeding an order.
3. **`quoteToken` is mandatory and short-lived.** Order creation requires a
   quote taken *after* the cart and address are final. Any cart edit between
   quote and order invalidates it.
4. **Shipping is a flat $85.00 below $600.01**, free at/above it. The quote
   tells you both (`shippingSaving.additionalAmount` = how much more to add).
5. **Order numbers are `YT` + 8 digits**; the numeric `id` is what the API uses.
6. **Product name matching**: names carry the dose (`Tirzepatide 10mg`,
   `BPC-157+TB-500(Standard) 10mg`, `KLOW80 (GHK-Cu + BPC + TB + KPV)`), so a
   name-only bot must normalise case/spacing and watch near-duplicates like
   `PE22-28` vs `PE22‑28` (hyphen vs non-breaking hyphen — two different SKUs).
7. **Session**: no cookies. Keep the JWT; re-login on 401 and cache the new
   `accessToken` (`expiresAt` is in the response).

## Reference bot recipe

```python
# 1. auth
tok = POST /auth/login {email, password}.accessToken
h   = {"accept":"application/json", "authorization": f"Bearer {tok}"}

# 2. resolve names -> productIds (data/products.json is a snapshot of step 0)
products = GET /products
by_name  = {normalise(p["name"]): p["id"] for p in products}

# 3. clear the cart, seed the lines
for line in GET /cart["items"]: DELETE /cart/items/{line["productId"]}
for each item: PUT /cart/items/{productId} {"quantity": q}

# 4. quote, then order
q = POST /order-quotes {"addressId": addr_id, "cartItems": [{"productId":…,"quantity":…}]}
o = POST /orders {"quoteToken": q["quoteToken"], "buyerNote": ""}

# 5. verify / undo
GET  /orders?page=1              # confirm o["orderNo"] with status "pending"
POST /orders/{o["id"]}/cancel {"reason": "…", "expectedUpdatedAt": <from order>}
```

## What the demo run proved (2026-12-08)

- 5 products added (TR10, BC5, NJ100, CND5, ET10) → subtotal $200.00,
  shipping $85.00, total $285.00.
- New address created (id 186, "Demo Bot Test", Austin TX) and used for the
  order — the default address was left untouched.
- Order `YT12086957` (id 258) placed, reached the payment step, never paid.
- Order cancelled (`status: cancelled`, `paymentStatus: unpaid`); summary moved
  `cancelled` 2 → 3, `payableTotal` $620 → $335.
- Address 186 deleted; address book back to 9 entries; cart emptied.

Second run (same day, API only — no UI clicks, no recorder):

- Address 187 created from the given details: Gus Tarrant / 4322 McGinn Drive /
  Little River, region "SC 2", postal "9566", +1 7604094153. Stored verbatim;
  country "USA" had no field to go in.
- Cart seeded with TSM10 ×2, RT30 ×5, RT10 ×2, TR20 ×2 → subtotal $827.00,
  shipping $0.00 (over the $600.01 threshold), total $827.00.
- Order `YT12080248` (id 259), status `pending`, `paymentStatus: unpaid`,
  recipient "Gus Tarrant", note "Placed via API".
- `PUT /addresses/187` probed with its own values → 200, so address edits work.
- Note: the account already held a Gus Tarrant address (id 156, same street,
  same phone, postal 29566). Two near-duplicate records now exist by design of
  the input, not by API error.

Raw captures: `docs/captures/` (request/response pairs, bodies truncated to
1.2 KB by the recorder; tokens redacted by the harness).
