# Role audit and implementation checklist

Implementation continuation: see [PLATFORM_BACKEND.md](PLATFORM_BACKEND.md). Added `platform.py`, `auctions.py`, shared transactional events and migrations 004–006. The draft checklist below records the starting audit.

- [x] Customer profile/address/preferences/saved-item persistence; shared product/cart/order APIs retained; auction browsing/bids/history/winner claim; enquiries/conversations/disputes; stored notices/read state.
- [x] Seller profile/business/shop persistence; approved-only owned product/auction/order operations; messages/dispute responses; unpaid reports/5% commission and notices.
- [x] Admin restrictions, auction/product moderation, order/delivery/cancellation controls, dispute decisions, audited monitoring, notifications/activity/reports and platform switches.
- [x] Database-clock row-locked bids, duplicate-key validation, reserved inventory, closing worker independent of apps, unique winner order, no-bid/cancel stock restoration.
- [x] Customer commission privacy, message contact-field omission/redaction, central restrictions plus legacy media enforcement, bounded/paginated reads.
- [x] Neon role/concurrency workflows and existing auth/product/storage regressions: 50 passing backend cases across final batches/focused verification. Mobile typecheck/37 JS regressions, admin production build/smoke and Android export passed. Detailed evidence is in the handoff.
- [ ] Actual approved delivery tariffs: no carrier costs supplied; production rates remain unconfigured.
- [ ] Manual physical Android/admin acceptance: follow the handoff sequence; not observed in this task.
- [ ] Payments, payment-verified fulfilment, refunds and payouts: explicitly deferred.

Inspected mobile/customer: AuthWelcome, Registration, Home, Search, ProductDetails, Cart, Checkout, Payment, LiveAuction, Notifications, Profile. Inspected seller: Pending/Registration, Dashboard, AddProduct/MyProducts, CreateAuction/MyAuctions, Orders, Notifications, Profile. Inspected admin: Dashboard/Reports, Sellers, Products, Orders/DeliveryPolicy, Records(Users/Admins/Auctions/Commissions), Settings, navigation/session stores. Audited FastAPI auth, products, commerce, legacy Node auth/media, migrations and live Neon table inventory.

Working foundations to retain: Neon OTP/password/session flow; approval dependency; product ownership/moderation/S3; cart/quotes/unpaid orders/idempotency/reservation/cancellation; 5% private commission; admin CORS and LAN startup. Live delivery policy is absent. Payments stay deferred.

Internal checklist:
- Customer: persistent profile/addresses/preferences/favourites; product filters/details; persistent cart/quotes/orders retained; real auction list/bids/history/winner claim; enquiries/order conversations; cancellations/disputes; notifications/read state.
- Seller: profile/business/approval retained; owned products/images/stock; real auction creation/inventory reservation/list; own sales/reports/commission; participant conversations/dispute responses; notifications/preferences. Pending users cannot use seller dependencies.
- Admin: account restrictions/management; approval retained; product/auction moderation; order/delivery/cancellation retained; dispute resolution; conversation monitoring audit; notifications/activity/statistics/reports/settings enforcement.
- Auction safety: row-locked bids, UTC database time, no self bidding, idempotency, persisted reservation, autonomous close worker, single winner and unique winner order, no app required.
- Privacy/safety: customer DTOs omit commission/earnings; conversation DTOs omit phone/address/contact fields and redact phone-like text; restrictions checked centrally; all writes validated and paginated reads bounded.
- Verification: regression + isolated real-Neon concurrency/workflows; build both frontends; restart service and verify live routes; keep test delivery rules out of production.

No commercial fees/deadlines/penalties/retention rules are to be invented. Missing values are grouped in one user question. Closing uses the seller's explicit schedule without automatic extensions. No payouts, paid receipts or payment-dependent fulfilment.
