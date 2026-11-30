# Stored product management

Implemented in the existing FastAPI API, Neon marketplace schema, Expo screens and admin Products page. Authentication and seller approval dependencies are reused. No changes to provider users, OTP, passwords or session issuance. No payments or auction publishing/bidding endpoints are added.

Migration `fastapi-backend/migrations/002_products.sql` preserves product IDs and rows, converts existing whole-unit prices and delivery fees to exact decimal columns, and adds location, visibility, listing type and updated time. Existing listings remain published and are classified as normal sales; the previous schema had no auction discriminator. Archive updates status only. There is no product deletion endpoint, so existing or future order references retain their product ID.

## Start

The product migration has been applied to the configured Neon database. On another environment:

```powershell
npm.cmd --prefix server ci
cd fastapi-backend
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py migrate --apply
cd ..
.\fastapi-backend\start.cmd
```

Restart an already running backend to load the new product routes and media validation. Start/restart the phone bundle with `npm.cmd run phone -- --clear`, and the admin with `npm.cmd run admin`.

## Storage

Existing private S3-compatible storage is used. The configured environment was verified with a real upload, signed download, and cleanup. Server-only configuration in `server/.env`:

- `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_S3_BUCKET`
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (and `AWS_SESSION_TOKEN` if required by the provider)
- Existing `DATABASE_URL` and authentication settings stay unchanged.

No additional storage account or credentials are required for the tested environment. Images are uploaded before a product is saved. Products store owned object keys, never device paths or signed URLs. Responses use one-hour signed URLs; refreshing reloads URLs. Uploads are restricted to fully decoded JPEG/PNG/WebP, at most 8 MB and 25 megapixels, with one to five images per listing. MIME mismatches, corrupt images, unavailable objects and another user's keys are rejected. Existing images are verified again when attached to a product. The Node media service remains on loopback, behind FastAPI.

## REST contract

All routes require the existing bearer session. List responses have `{items,total,limit,offset}`; default page size is 24, maximum 100, and negative offsets are rejected.

| Route | Permission | Behavior |
| --- | --- | --- |
| `GET /products?q=&category=&limit=&offset=` | Signed-in customer | Published normal sales with available stock |
| `GET /products/{id}` | Signed-in customer | Published normal-sale detail, otherwise 404 |
| `GET /seller/products?limit=&offset=` | Approved seller | Own listings, including zero stock, hidden and archived |
| `POST /products` or `/seller/products` | Approved seller | Create published normal-sale listing |
| `PATCH /seller/products/{id}` | Approved owner | Save all editable fields; retain visibility |
| `POST /seller/products/{id}/archive` | Approved owner | Archive without deleting |
| `GET /admin/products?q=&status=&limit=&offset=` | Admin | All listings with seller name, email and business |
| `PATCH /admin/products/{id}` | Admin | Set `status` to `published`, `hidden` or `archived` |
| `POST /uploads` | Signed-in account | Existing media upload, now with full image validation |

Create/edit fields: `name` (displayed as Product Name/title), `description`, `category`, `price`, `stock`, `deliveryFee`, `condition` (`New`, `Used`, `Refurbished`), `images` (owned uploaded keys), `location`, optional `listing_type: "sale"`. Decimal amounts are sent and returned as strings; PostgreSQL and Python use exact decimals. Zero stock is valid and removes a product from customer discovery. Edits require the full field set. Seller identity and visibility cannot be supplied by sellers. An approved seller accessing another seller's product receives 404; customers/pending sellers receive 403 on management routes. Signed-in customers cannot use admin routes.

Seller forms and inventory use REST writes and paginated reads. Home/Search use server search/category filters and load-more pagination. Details use their own ID endpoint, so products beyond the first catalog page open correctly. Cart product reads also resolve individual IDs. Connected catalog prices match stored prices; legacy preview discount utilities remain for older local-preview tests only. Admin Products has server search, status filters, pagination and publish/hide/archive controls. Existing records missing the newly required description/location can be completed through Edit all product details.

## Verification

```powershell
npm.cmd run typecheck
npm.cmd test
node --test server/product-images.test.mjs
npm.cmd run admin:build
node node_modules/expo/bin/cli export --platform android --output-dir dist/product-verification
cd fastapi-backend
$env:RUN_DB_TESTS='1'
$env:RUN_STORAGE_TESTS='1'
.\.venv\Scripts\python.exe -m pytest tests -q -p no:cacheprovider
```

SQL lifecycle/permission tests use real Neon transactions that are rolled back, including temporary application/role changes. Their media boundary is mocked. The separate live storage test uses the real API, existing identities, real PostgreSQL commits and real storage. It creates temporary sessions, one product and one object and removes only those generated test records afterward. It starts an isolated media process on loopback port 3002; it never sends OTP email or changes a user's password. Cross-seller isolation, pending sellers and permissions are covered by rollback tests; real image downloads and fresh API-instance persistence are covered by the live storage test. These are automated API/build checks; manual phone interaction is not asserted.
