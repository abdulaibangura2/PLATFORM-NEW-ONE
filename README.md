# Online Auction Platform

Current connected implementation: see [PLATFORM_BACKEND.md](PLATFORM_BACKEND.md) for role features, auction closing, messaging/disputes, restrictions/settings, verification, configuration and phone/admin acceptance steps. This supersedes the historical local-preview descriptions below. Payments remain deferred and delivery quotes use saved seller fees unless an administrator configures area rates.

Cart, address-based delivery quotes and unpaid orders now use persistent REST records. See [CART_ORDERS.md](CART_ORDERS.md) for endpoints, lifecycle rules and verification. Delivery uses saved seller fees once per listing with no discount by default. Administrators can override this under Settings > Delivery Rules. No payment integration is active.

Current product management uses the shared REST API on port 8000 and the existing Neon database/private object storage. Seller create/edit/stock/archive, customer catalog/search/details, and admin publication controls are connected to the same stored records. See [PRODUCT_MANAGEMENT.md](PRODUCT_MANAGEMENT.md) for the current setup, endpoints and verification commands. Restart the backend after upgrading, then run `npm.cmd run phone -- --clear`. Historical preview notes below describe earlier local-only modules. Authentication, OTP and seller approval remain in place.

The separate React + Vite admin frontend is in [admin/](admin/README.md). Start it with `npm run admin`; build it with `npm run admin:build`. The existing Expo mobile app still uses `npm start`.

Expo / React Native frontend with twelve buyer screens and nine seller screens. Seller screens include Registration, Dashboard, Add Product, Create Auction, Products, Auctions, Orders, Notifications, and Profile.

## Run

The mobile app targets **Expo SDK 58**, with Expo pinned to **58.0.5**. Use a supported Node.js release: 22.13+, 24.3+, or 26+ (Node 24 LTS is suitable). Use an SDK 58-compatible Expo Go installation or a development build. See the [SDK 58 release notes](https://expo.dev/changelog/sdk-58) and [Expo upgrade guide](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/).

```sh
npm install
npm start
```

Scan the QR code in an SDK 58-compatible Expo Go build, or run `npm run android`, `npm run ios` (macOS required for the iOS simulator), or `npm run web`. After changing SDK versions, stop the previous Expo process and run `npm run phone -- --clear` to check the backend and rebuild the phone bundle. Keep the phone and computer on the same Wi-Fi. The React + Vite admin app has its own dependencies in `admin/`.

## Structure

```text
App.tsx                       App providers and screen routing
src/
  api/products.ts             Typed demo product adapter
  api/account.ts              Auction and notification demo adapters
  components/                 Shared branding and gradient button
  screens/                    Buyer mobile screens
  screens/seller/             Nine seller journey screens
  store/useAppStore.ts        Zustand navigation, session, and filters
  store/useSellerStore.ts     Seller onboarding, inventory, drafts, and auctions
  theme.ts                    Shared colors
```

TanStack Query manages asynchronous product loading, caching, and retry state. Zustand manages navigation, selected categories, tabs, and the demo session. React Hook Form manages buyer/seller registration, required fields, email/phone validation, minimum password length, password confirmation, and terms acceptance.

## Preview scope

Registration is local and resets on reload. Sign in opens the home preview; authentication and live bidding are not connected. Product and hero photos are substitute Unsplash images and require internet. The supplied reference is a small composite image, so exact original photos, font assets, and pixel measurements are unavailable. Production requires a backend, authentication, auction endpoints, and legal policies.

Open Search from the bottom navigation. Tap a product for details, or the cart icon for the cart. The demo starts with the reference's three cart products: iPhone 15 Pro, Nike Sneakers, and MacBook Air. Quantities, removal, favorites, and totals work in memory. Subtotal is Le 20,300,000 and delivery is Le 50,000. Buy Now checks out one product without modifying the cart. Checkout supports delivery editing with React Hook Form and payment-method selection; Proceed to Payment opens Payment. Pay Now displays a clearly labeled demo and never charges or places an order.

Payment offers Orange Money, Airtel Money, other mobile-money providers, Card, and Bank Transfer. The choice is shared with Checkout and Profile. No credentials are collected.

Open Live Auction from Bids, the home banner, or MacBook product details. The MacBook Air M2 demo starts at Le 10,250,000 with 28 bids and a 12:25 countdown measured from app initialization. Place Bid opens a validated React Hook Form; TanStack Query mutation state controls submission. Bids update the local amount, count, and history. Bids below the next minimum, invalid numbers, and submissions after expiry are rejected. No binding bid is sent externally.

Open Notifications using the bell on Home or Profile. Notices open auction details, a demo order, a product, or a demo message and are marked read. Profile includes orders, saved products, bid activity, address editing, payment preferences, help, settings, and logout. Logout clears local account data. Android hardware back navigation is supported. Production authentication, auctions, messaging, shipping, and payment services remain to be connected.

## Seller journey

Seller registration is a six-step wizard covering personal details, business, bank, shop, identity, and terms. Customer sign-up and login open the customer home screen.

Dashboard menus show local inventory, orders, commissions, reports, and settings. Open Products, then Add Product. Choose up to five images from the device photo library using Expo Image Picker, or select the demo image. Product names, categories, whole-number prices, stock, and image presence are validated. Next saves the product and opens Create Auction with that product selected. Existing MacBook inventory can also be selected from Products.

Create Auction validates the selected product, starting price, minimum increment, future start time, and end time. Dates use device-local `YYYY-MM-DD HH:mm` input and default to future dates rather than the reference's expired 2024 dates. Successful creation saves a demo auction locally and links to My Auctions. Product and auction form drafts survive back navigation. No products or auctions are published externally. Logout clears seller session data. Photos in the reference are represented by substitute imagery.

Dashboard now links to Products, Auctions, and Orders. My Products starts with the four visible reference products. Tap a product to edit its price and stock or create an auction. Zero stock shows Out of stock and cannot start a new auction. My Auctions shows the four reference auction examples, recalculates Scheduled/Active/Ended status from timestamps, and includes newly created local auctions. The sample PS5 is archived from the current product list while its historical auction remains available. Demo fixtures are restored on logout.

Orders uses TanStack Query with loading, retry, and empty states. Its recent preview shows the reference's three orders. All, Pending, Processing, and Delivered filters work; All also includes Shipped orders. View All Orders expands to all five demo orders, including two delivered examples. Tap an order to see its demo customer, delivery destination, total, and status. These records do not represent live transactions.

Seller Notifications is accessible from the bell on Dashboard or Profile. It loads the five reference events through TanStack Query, marks tapped events read, and links to seller orders, auctions, inventory, or a demo buyer message. Events are fixtures rather than live stock, order, or bid updates. Seller read states are separate from buyer notifications.

Profile in seller navigation opens the seller profile. Business Information provides validated editing for seller name, email, business, shop, and address. Products, Auctions, and Orders open the respective management screens. Commissions and Help & Support use local panels. Settings includes a working Show read notifications preference and logout. Logout resets seller data and notification preferences.

## Checks

```sh
npm run typecheck
npm test
npx expo install --check
npx expo export --platform all
```


Customer catalog updates: newly saved products appear first. Entering Home clears old category filters. Browser inventory and auctions persist on the same origin and synchronize across tabs; uploaded web photos are stored as data URLs. Browser storage is local to that browser, not a shared marketplace backend. Android and iOS inventory and auctions persist in the app documents directory; new selected product photos are copied there before saving. Different devices and browsers require a shared backend and hosted image storage.


## Faster Android QR preview

Run `npm run phone` to serve the Android Expo Go preview over the local network with development mode and lazy chunks disabled. Keep the phone and computer on the same Wi-Fi. The first bundle still needs to compile and download; later loads reuse Metro caches. Use `npm start` for normal development with debugging. Avoid `--no-dev` in Expo Go for this project: native lazy chunks require a development server URL. Restart Metro after changing metro.config.js. Inline requires defer unused screen modules until they are needed.



## Neon cloud integration

See server/README.md. The server uses PostgreSQL and the private assets storage bucket. Local credentials are in ignored server/.env; root .env contains only the public API address. Run `npm run api:phone` when the computer IP changes, then `npm run phone` on the same Wi-Fi as the phone. Phone startup checks API health and starts the local authentication and shared API services on ports 3001 and 8000 when needed. On first setup, run `fastapi-backend\start.cmd` to install Python dependencies. Keep the startup process running while using the app. Register/login through Neon Auth before publishing or viewing cloud products. Existing local listings are not automatically uploaded. Seller price/stock edits and auctions remain local until their APIs are implemented.


## Shared mobile/admin API and seller approval

See [fastapi-backend/README.md](fastapi-backend/README.md) for the existing Neon OTP architecture, additive migration, server-side permissions, Windows startup, phone URL configuration, admin provisioning, and verified test results. Start both existing authentication and the shared API with `fastapi-backend\start.cmd`. The mobile/public API now uses port 8000; the existing authentication/media service stays on loopback port 3001.
