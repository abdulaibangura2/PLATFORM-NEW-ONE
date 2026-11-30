# Cart, delivery and unpaid orders

This module uses the existing FastAPI REST API and Neon `marketplace` schema. OTP authentication, seller approval, product IDs, product management and private storage are retained. Migration `003_cart_orders.sql` is additive and has been applied to the configured database. No live delivery rates were inserted.

## Required business configuration

When no admin delivery policy exists, checkout uses each product listing's stored seller delivery fee once per distinct listing, regardless of quantity. There is no zone surcharge or delivery discount. Customers still supply their full address, area and phone. These fees do not verify carrier coverage or dispatch availability.

Admin Settings > Delivery Rules can replace seller pricing with explicit area rates. A saved inactive policy disables quotes; it never falls back to seller pricing. Active area rules restrict quotes to the configured aliases and retain their fee and discount settings. Changing product delivery fees or saving a policy invalidates affected outstanding quotes at order confirmation.

For one order-wide base fee, exact cents are allocated among sellers in proportion to product subtotals, using deterministic largest remainder allocation. Each seller's base fee is allocated equally among their distinct listings. Added per-listing delivery fees belong to that listing. The delivery discount applies only to the delivery shares of eligible listings after the configured eligible-quantity threshold is met. Currency is rounded half-up to cents per seller. There are no automatic product-price discounts in this module.

## REST API

All endpoints require existing bearer authentication. Customer IDs, prices, commission, discounts and totals are never accepted from clients.

| Endpoint | Behavior |
| --- | --- |
| `GET /cart` | Own stored items, current prices, availability and exact product subtotal |
| `POST /cart/items` | Add `{product_id,quantity}` to own cart after stock/visibility validation |
| `PATCH /cart/items/{product_id}` | Set `{quantity}`; zero removes a line, including an unavailable line |
| `GET /delivery/areas` | Whether configured, supported zones and area aliases |
| `POST /delivery/quote` | Recipient `name,address,area,phone`; optional `product_id` for one-unit Buy Now from the cart |
| `POST /orders` | `{quote_id,idempotency_key}` only; server recalculates and reserves stock transactionally |
| `GET /orders`, `GET /orders/{id}` | Own customer history/details, without commission or seller earnings |
| `POST /orders/{id}/cancel` | Cancel own unpaid order and restore each reserved item once |
| `GET /seller/orders`, `GET /seller/orders/{id}` | Approved seller's own order groups/items and required recipient/address information |
| `PATCH /seller/orders/{id}/status` | Cancel only that seller's group; fulfilment transitions are denied while unpaid |
| `GET /seller/commissions` | Own pending 5% commission and seller earnings, excluding cancelled groups |
| `GET /admin/orders`, `GET /admin/orders/{id}` | Complete order and seller breakdown |
| `PATCH /admin/orders/{id}/status` | Cancel whole unpaid order; no paid/fulfilment override |
| `GET/POST /admin/delivery-policy` | Administrator-only retrieval/configuration of the complete delivery policy |

Order list pagination uses `limit` (default 24, maximum 100) and `offset`. Cart quantity is an integer from 1 to 10,000; up to 100 distinct listings are supported. Cart mutation/placement serializes on the customer's profile row. Product reservations lock product rows in stable UUID order and use stock-guarded updates. No cart add reserves stock; availability is checked again at quote/placement. Hidden, archived, auction and insufficient-stock listings cannot be ordered.

Quotes last ten minutes and bind address, selected cart contents, current product details/prices and the delivery policy revision. Changed prices/cart/rules require a fresh quote. Orders have a unique buyer/submission key and a unique quote ID. Retrying the same key/quote returns the same order, including after the cart has been cleared. Reusing a key for another quote is rejected. Reusing a consumed quote with a new key is also rejected.

Normal checkout purchases all quoted cart units. Buy Now quotes one unit of the selected stored cart listing and leaves all other items and remaining units in the cart. Purchased units are removed only within the successful stock/order transaction. A failure rolls back both stock and cart changes.

## Lifecycle, money and privacy

Every new order starts `pending_payment`, with `payment_status: unpaid`. The demo payment action records the order as paid and calculates the 5% commission locally; it does not collect or transfer money. Stock stays reserved until payment simulation or explicit cancellation.

Customer/admin cancellation cancels the whole order. A seller can cancel only its own group. Cancellation locks the order and products and restores only items whose `stock_restored` flag is false, in the same transaction. Repeated/concurrent cancellation does not add stock again. Partial seller cancellation leaves other groups pending. Original totals/snapshots remain immutable; `active_total` is the remaining unpaid amount and `cancelled_total` is the cancelled amount, using the original allocated fees. Cancelling all groups sets the whole order to `cancelled`. Archived product references remain intact.

Product, address, unit price, quantity, rule revision, complete fee breakdown, seller and commission snapshots are stored. PostgreSQL numeric and Python Decimal handle money; customer monetary strings are formatted without floating point in checkout. The fixed platform commission is 5% of each seller's product subtotal, excluding delivery. Commission/earnings snapshots and current amounts are returned only by approved seller/admin views. Customer responses use an explicit whitelist even for an account that also has an admin role. Cancelled groups have zero pending commission/earnings; demo payment never claims that funds moved.

## Run and verify

Restart the running FastAPI process after updating code. Keep the existing authentication/media service running, or use the combined launcher after stopping previous copies:

```powershell
.\fastapi-backend\start.cmd
npm.cmd run phone -- --clear
npm.cmd run admin
```

Use separate terminals for these long-running commands. For another database environment, review/apply all migrations with `fastapi-backend/manage.py migrate` and `migrate --apply` first.

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run admin:build
node node_modules/expo/bin/cli export --platform android --output-dir dist/commerce-verification
cd fastapi-backend
$env:RUN_DB_TESTS='1'
$env:RUN_STORAGE_TESTS='1'
.\.venv\Scripts\python.exe -m pytest tests -q -p no:cacheprovider
```

Commerce lifecycle tests use explicit synthetic rates only in rolled-back transactions. Concurrency tests create isolated `commerce_test_<uuid>` tables in the same Neon database, use separate committed API connections and simultaneous requests, then remove that generated schema. They never configure live delivery or overwrite live carts, products, orders, users or provider authentication. Tests cover persistence, quantity/stock rejection, fee/discount bases, ownership, unpaid orders, seller/admin visibility, idempotency, overselling and exactly-once cancellation. Product tests include the separate real-S3 upload/download regression. Build/API tests do not assert manual phone interaction or business-approved delivery tariffs.

## Recorded verification results

- Full regression suite: 44 backend tests passed, including existing authentication/product tests, real S3 integration, and the two isolated concurrent order/cancellation cases.
- JavaScript suite: 37 tests passed. TypeScript check passed.
- Admin production build and Android production export passed.
- Restarted live FastAPI and Node media services; `/health`, authenticated `/products`, `/cart`, `/orders`, and `/delivery/areas` returned HTTP 200 in live smoke checks.
- Live delivery remains unconfigured. Live order placement at business-approved rates and manual phone/browser interaction are not claimed as tested.
