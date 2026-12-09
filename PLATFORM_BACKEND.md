# Connected platform handoff

Current implementation supersedes the older local-preview descriptions in README.md. Existing Neon OTP/password/session verification, seller approval, private image storage, products and commerce remain in place. No provider authentication tables or existing business records were reset.

## Connected features

| Role | Persistent features |
| --- | --- |
| Customer | Profile name/phone; saved delivery addresses and default address; product search/category filters; saved products; cart; configured address quotes; unpaid checkout/order history and cancellation; auction list, bids and own bid history; winner notifications and one unpaid winner order after delivery quote; product enquiries, order conversations, disputes; notifications/read state; preferences. |
| Seller | Existing application/approval; own profile/business/shop details; owned products/images/stock/archive; stock-reserving auction creation and own listings; own order groups/cancellation; participant messaging and dispute responses; unpaid sales/5% commission reports; notifications and settings. |
| Admin | Existing seller review; user restrictions; product and auction moderation; order/delivery controls and explicit cancellation; dispute decisions; audited conversation monitoring; stored activity/notifications; financial reports; persistent platform switches and account display preferences. |

Pending/rejected sellers can authenticate and inspect their application; approved-seller dependencies protect seller operations. Restrictions protect both FastAPI and direct legacy media access. Restricted users can still read their own identity/application status and sign out. Administrator restrictions cannot be applied to administrator accounts through the user-management control.

## Money, stock and auctions

- Existing delivery policy and allocation calculations are reused. Rates are not seeded. Product prices, address fees, delivery discounts and 5% commission are calculated server-side using Decimal/PostgreSQL numeric. Existing product/fee snapshots remain immutable in historical orders.
- Customer order and winner responses use the customer DTO: no commission or seller earnings fields, including when the customer also holds an admin role.
- Each auction reserves one available product unit at creation. Auction creation and order placement lock the product row. An auction can coexist with remaining sale stock. The auction retains its product/image/delivery-fee snapshot even after listing changes.
- Bids lock the auction, reject self-bidding, validate the database clock and minimum, and use per-bidder submission keys. Retrying a key with different content is rejected.
- A closing worker runs inside each API process every five seconds, without an app open. Competing workers use `FOR UPDATE SKIP LOCKED`; a winning bid and closing notifications commit together. Due auctions are caught up after service restart. The API service must remain running.
- No-bid closing releases stock once. A winning unit stays reserved until the winner supplies an address, accepts a configured quote and creates the unpaid winner order. The auction's unique order reference prevents second winner orders. Cancelling that order restores its unit once; retrying the claim returns the original order, including if cancelled.
- No claim deadline, automatic bid extension, auction penalty or reservation expiry has been invented. An admin can hide an auction with bids. Cancelling an auction with bids is disabled until an explicit bid-cancellation policy exists; no-bid cancellation restores the reserved unit.
- Seller forms send the product's last update timestamp so a stale stock edit is rejected after concurrent changes. Existing API clients may omit this optional compatibility field.
- New orders start `pending_payment`/`unpaid` and can be marked paid through a demo action; this records no real collection or transfer. No external payment provider, payout, or withdrawal integration is active.

## Conversations and disputes

Only the customer and the approved seller participant can access a conversation. Product enquiries derive the seller from the product; order conversations verify the customer's order and seller group. The client cannot choose another customer's identity. Responses omit phone/address/profile contact fields, and phone-like numeric strings are redacted when storing and reading message bodies. Bidders are shown as â€œBidderâ€/â€œYouâ€, without contact details.

Enquiries go to the listing's stored owner, not another seller account used for testing. New enquiries/messages require an approved, unrestricted seller; existing history retains its original ownership. Buyer/seller inboxes show redacted participant names, listing subject and latest-message preview, use separate account caches, refresh on opening and every five seconds, and include a manual refresh control. Message notifications open the exact conversation. A send confirmation means the message is stored, not that the recipient has read it.

Admin message reads use a separate admin endpoint and create a `conversation_monitored` activity event. Disputes are scoped to an order's customer/seller group. Seller responses and final admin decisions persist. A resolution records the decision only: order cancellation remains an explicit separate operation, and no financial action is simulated.

Mobile polls bids/messages every five seconds and other active lists approximately every 10â€“15 seconds; it invalidates queries on foregrounding and mutations. Account caches clear on account changes. Admin lists poll and refetch after mutations. Paginated endpoints bound reads; major mobile lists include paging controls.

## Configuration still required

Live delivery remains deliberately unconfigured. In **Admin â†’ Orders â†’ Delivery Rules**, enter real supported areas/fees, fee basis (order/seller/listing), listing fee replacement/addition and the approved multi-item discount settings. The user delegated implementation decisions, but no actual carrier costs were supplied. Synthetic test rates are used only in isolated schemas or rolled-back transactions, never as production rates. Ordinary and winner-order confirmation remain unavailable until a live policy is configured.

Existing server-only Neon/storage credentials are reused from `server/.env`; optional FastAPI overrides remain in `fastapi-backend/.env`. Nothing secret belongs in `EXPO_PUBLIC_*` or `VITE_*`. The phone's public API URL was configured for the current active LAN adapter on port 8000. Reconfigure it if the computer's IP changes.

Admin CORS defaults to exactly `http://127.0.0.1:5173` and `http://localhost:5173`. Set `ADMIN_ORIGINS` to exact additional deployed origins if required. Use HTTPS for deployed frontends/APIs. The local API listens on `0.0.0.0:8000`; the existing auth/media service stays on loopback `127.0.0.1:3001`.

## Startup commands

Run these in separate PowerShell terminals from the repository root:

```powershell
.\fastapi-backend\start.cmd
```

```powershell
npm.cmd run api:phone
npm.cmd run phone -- --clear
```

```powershell
npm.cmd run admin
```

Open admin at `http://127.0.0.1:5173`. The API was restarted during implementation; stop that existing project API launcher before starting another copy. The launcher refuses duplicate occupied ports. Keep the API and Expo processes running while testing on the same Wi-Fi. Permit inbound TCP 8000 on the trusted Windows network if the phone cannot reach it. Admin does not need to be exposed to the phone.

Migrations `004_platform_features`, `005_seller_business` and `006_seller_form_details` were applied additively. Existing seller wizard bank-name/account-holder fields and confirmations are stored as profile metadata; they do not verify identity, change approval, collect bank credentials or enable payouts. For another environment:

```powershell
.\fastapi-backend\.venv\Scripts\python.exe fastapi-backend/manage.py inspect
.\fastapi-backend\.venv\Scripts\python.exe fastapi-backend/manage.py migrate
.\fastapi-backend\.venv\Scripts\python.exe fastapi-backend/manage.py migrate --apply
```

## Automated verification

The final complete test collection ran in three independent batches: 42 existing authentication/product/commerce/storage tests passed, two isolated stock-concurrency tests passed, and five isolated platform tests passed. Auction fixtures schedule from the database clock. The additional seller-wizard persistence/approval test also passed: 50 passing backend cases across these runs. No test batch resets production business records.

Mobile TypeScript and all 37 JavaScript regression tests passed. Admin TypeScript, production build and SSR/HTTP-boundary smoke passed. Android Hermes production export passed. The restarted live API returned health 200, protected-route 401 responses and invalid-login 401; Neon Auth connectivity also passed.

The platform workflows cover same-amount simultaneous bids (one accepted), duplicate bid requests, self/late bids, winner-only claims, simultaneous duplicate winner orders, unpaid response privacy, exactly-once stock restoration, address ownership, saved preferences/items, message ownership/redaction/idempotency, audited admin reads, disputes, account restrictions and maintenance/messaging controls. Existing seller-approval/auth/storage regressions remain part of the suite.

Commands:

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run admin:build
npm.cmd --prefix admin test
node node_modules/expo/bin/cli export --platform android --output-dir dist/platform-verification
```

```powershell
cd fastapi-backend
$env:RUN_DB_TESTS='1'
$env:RUN_STORAGE_TESTS='1'
.\.venv\Scripts\python.exe -m pytest tests -q -p no:cacheprovider
```

The database tests use rollback transactions or generated isolated schemas. The existing storage test creates and removes only its temporary product/photo/sessions. No real emailed OTP or manual physical-phone interaction is asserted by these automated tests. The admin smoke test mocks its HTTP boundary; it does not prove a real admin browser interaction.

## Phone and admin acceptance sequence

1. Sign in on the phone through the existing flow. Save/edit an address, choose a default, update profile/settings, save a product, then sign out/in and verify those values reload.
2. Sign in as an approved seller. Create/edit a product, then create an auction with start/end later than the displayed marketplace time. Check reserved stock. A pending seller should remain on its application/status screen and be denied seller operations.
3. As a different customer, browse auctions and bid. Check the seller notification and bid history. Try a bid below minimum. Leave the app closed until after closing, reopen, and check the stored winner notice.
4. After an actual delivery policy is configured in admin, request and review the winner delivery quote, then create the unpaid winner order. Retry confirmation: there must be one order. Check it on customer, seller and admin screens. Paid revenue must stay zero.
5. Add normal products to the cart; review area-based fees/discounts and place an unpaid order. Confirm customer responses/screens show no commission. Seller/admin see the 5% pending breakdown. Cancel and refresh all roles; stock must restore once.
6. From product details choose **Ask Seller**, or open an order conversation. Reply from **Seller â†’ Messages**. A phone-like number should display as `[contact removed]`. A different customer must not access it. In **Admin â†’ Orders â†’ Conversation monitoring**, inspect it and check the activity record.
7. Open an order dispute, respond as its seller, and resolve as admin. Verify the decision persists. Restrict that customer in **Admin â†’ Users â†’ account details** and confirm protected actions fail; then remove the restriction. Exercise the admin auction/messaging/maintenance switches and refresh the phone.

Manual phone/browser acceptance, live business-approved delivery pricing, and production hosting/uptime remain untested or deferred. New orders use a local demo payment simulation; it marks the order paid and calculates commission but does not collect money or transfer funds. No external payment provider or payout operation is enabled.
