# Shared auction API

Current feature implementation and startup/verification handoff: [PLATFORM_BACKEND.md](../PLATFORM_BACKEND.md). The approval-only scope and local-auction limitations described later in this historical document have been superseded by the additive platform modules.

This API connects the existing Expo app and Vite admin to the **existing** Neon database. It adds seller approval and administrator authorization. Payments are not integrated. Existing mobile/admin styles and business screens are retained.

## Authentication: inspected, not assumed

`server/neon-otp.mjs` calls **Neon Auth / Managed Better Auth** at `NEON_AUTH_URL`. The live database contains its `neon_auth` user, account, session and JWKS tables. Neon is the identity provider; PostgreSQL is storage, not the token verifier.

Provider-supported server verification is described in [Neon's JWT documentation](https://neon.com/docs/auth/guides/plugins/jwt): obtain a provider JWT through its authenticated token endpoint and verify its signature against `/.well-known/jwks.json`, plus issuer, audience and expiry. Provider opaque session cookies are a separate credential and must not be decoded as JWTs. See also [authentication flow](https://neon.com/docs/auth/authentication-flow) and [email OTP](https://neon.com/docs/auth/guides/plugins/email-otp).

**This repository already has a different token at its app boundary:** after successful provider OTP verification, `server/index.mjs` issues a 64-character random marketplace token, stores only its SHA-256 hash in `marketplace.sessions`, and marks it `otp_verified=true`. Existing password login reuses accounts whose password was established through this OTP flow. FastAPI preserves this existing contract: hash the bearer token, look up the authoritative session, check expiry and `otp_verified`, confirm the provider identity exists and is not banned, then look up server-managed permissions. It does not mint another token, re-hash passwords, replace OTP, treat a database password as a user token, or trust a client-supplied role.

The current provider `emailVerified` field is not assumed to equal this repository's completed sign-in OTP flow. Existing `otp_verified` marketplace sessions remain authoritative for that flow. Provider and marketplace sessions retain their existing separate revocation semantics: app logout revokes the marketplace token; provider bans are checked on API calls. Direct provider JWTs/cookies are intentionally not accepted by these REST endpoints. No provider auth tables are migrated.

The shared API forwards the existing `/auth/register`, `/auth/login`, `/auth/otp/verify`, `/auth/otp/resend`, `/auth/logout`, uploads and product functionality to the existing Node service. `/auth/otp/request` is a small addition to that same Node OTP implementation for signing into an **existing** account without changing its password. It sends through the same provider, writes the same challenge table and completes through the same verification handler. This supports older OTP accounts without a saved password and powers the admin's email-code option.

## Windows startup

For local admin development, `npm.cmd run admin` now checks both backend health endpoints before opening or reusing Vite. It starts missing local services on ports 3001 and 8000 using the existing Python environment, and waits for readiness. Keep that terminal running; services it starts are stopped when the launcher exits. Existing healthy services are reused. First-time Python dependency setup still uses `start.cmd` below.

From the repository root:

```powershell
.\fastapi-backend\start.cmd
```

This supervises the existing Node auth/media service on `127.0.0.1:3001` and FastAPI on `0.0.0.0:8000`. Do not run a second copy of either service. Stop the previous service before restarting. Node remains required for existing auth, image upload and products. The first startup installs the tested versions in `requirements.lock.txt` as isolated dependencies into `fastapi-backend/.venv`; subsequent startup is faster. Logs do not print database URLs, privileged keys, passwords, codes or tokens.

In a second terminal:

```powershell
npm.cmd --prefix admin run dev
```

Admin: `http://127.0.0.1:5173`. Interactive API documentation: `http://127.0.0.1:8000/docs`. OpenAPI: `/openapi.json`.

## Server-only configuration

The API reads `server/.env` for the existing `DATABASE_URL`, then optional `fastapi-backend/.env` overrides. Do not copy secrets to frontend environment files. See `.env.example`. TLS uses `sslmode=verify-full` and a trusted CA bundle, including on Windows. URLs explicitly disabling or weakening SSL are rejected. Existing required channel binding is preserved.

`LEGACY_API_URL` defaults to loopback port 3001. Remote upstreams must use HTTPS. `ADMIN_ORIGINS` is a comma-separated exact allowlist, defaulting to localhost/127.0.0.1 port 5173. Add production admin origins when deploying. `API_PORT` may change the FastAPI listening port. Production frontend URLs must use HTTPS.

Admin `admin/.env` contains only the public URL:

```dotenv
VITE_API_URL=http://localhost:8000
```

For a physical Android phone, keep the phone and computer on the same network and set the **root** `.env`:

```dotenv
EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:8000
```

Run `npm.cmd run api:phone` from the root to configure the active LAN adapter automatically (or `npm.cmd run api:phone -- YOUR_LAN_IP` when multiple adapters are active). Then restart Expo.

`localhost` on a phone means the phone, not your computer. Use the active LAN IPv4 address from `ipconfig`, permit inbound TCP 8000 on the trusted/private Windows network if needed, and restart Expo with `npm.cmd run phone -- --clear`. For a hosted API, use its HTTPS URL. This task updates the existing development URL's port from 3001 to 8000; verify that its IP still matches your computer. No database/service secrets belong in `VITE_*` or `EXPO_PUBLIC_*` variables.

## Reviewed migration and admin provisioning

Live `information_schema` was inspected before migration. `migrations/001_seller_approval.sql` is additive and transactional: new tables only, no delete/reset/rewrite of users, profiles, sessions, products, passwords or provider tables. No automatic migrations run on startup. Existing sellers are not silently auto-approved; their records/products remain, and they submit an application for review.

```powershell
cd fastapi-backend
.venv\Scripts\python.exe manage.py inspect
.venv\Scripts\python.exe manage.py migrate
# Review printed SQL, then:
.venv\Scripts\python.exe manage.py migrate --apply
.venv\Scripts\python.exe manage.py grant-admin --email EXISTING_ACCOUNT_EMAIL
```

The CLI checks that exactly one existing non-banned profile matches the provider identity. An operator-authorized grant is not an authentication bypass: admin REST access still requires the account's valid OTP-verified app session. No public endpoint grants/revokes admin, and registration cannot request admin. The requested admin was provisioned during this implementation. Use that existing account's email OTP option if it has no saved password. Admin credentials are held in memory, so refresh requires sign-in again.

## Seller review flow

1. Existing mobile signup and real OTP verification complete unchanged.
2. Verified mobile session calls `POST /seller/application`. A unique application becomes pending; duplicate submits do not duplicate events. Rejected applications may be resubmitted. Already approved applications cannot overwrite their review.
3. Mobile shows a pending/rejected screen and polls every 10 seconds, including an immediate refresh when foregrounded. It supports manual refresh, rejected reason/resubmission, customer browsing and sign-out.
4. Admin opens **Sellers**, reads the application detail, and approves or rejects it. Rejection requires a reason. Reviews use a row lock and reject conflicting second reviews. An admin cannot review their own application.
5. Approval and its notification/event commit in one transaction. Mobile refresh sees approval, opens the seller dashboard and loads inventory. The API checks approval on every seller product request. Direct old Node product endpoints enforce the same database approval, preventing gateway bypass.

Customer browsing is available to authenticated customers. Pending/rejected customers cannot publish products. Approved sellers still cannot call admin routes. Admin permission is taken only from `marketplace.role_assignments`, never `body.role`, profile edits or the client-selected login mode.

Admin counts, application list, notifications and recent activity use stored records; no fake growth percentages or sample activity. Growth shows event counts for the latest 12 months. Users, products and admin lists read existing records. Orders, auctions and commissions have no shared database tables in the inspected schema and return empty lists instead of inventing records. Existing local auction screens remain; publishing a real auction and payment settlement are outside this approval API implementation.

## Tests and verification

```powershell
cd fastapi-backend
.venv\Scripts\python.exe -m pytest -q
$env:RUN_DB_TESTS='1'
.venv\Scripts\python.exe -m pytest -q
# From repository root:
npm.cmd test
npm.cmd run typecheck
npm.cmd --prefix admin test
npm.cmd --prefix admin run build
```

The Neon integration test uses existing identities within a transaction that is always rolled back. It mocks **only the existing OTP/media HTTP boundary**, then exercises real SQL for session verification, application submission/list/detail, review, immediate seller access, rejection/resubmission, counts, events, notifications, owner-only reads, expired/unverified/revoked tokens, and customer/seller admin denial. It does not send test emails, store test users or alter provider identities. Frontend smoke tests mock the HTTP boundary and are not proof of real delivery.

During this implementation the migration and database test passed against live Neon; live `/health` returned 200, protected unauthenticated routes returned 401, the existing auth service rejected invalid credentials, and the provider JWKS endpoint was reachable. The user separately completed a real emailed OTP and confirmed the connected admin dashboard opened. A full seller submission/review through a physical Android device has not been observed; verify the LAN URL and perform that final device acceptance test. Do not equate the rollback integration test with an observed production-device flow.
