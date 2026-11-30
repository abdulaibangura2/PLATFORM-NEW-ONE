# Marketplace backend

Current products are managed by FastAPI on port 8000. This Node service runs on loopback port 3001 for the existing authentication and media functionality. See [product management](../PRODUCT_MANAGEMENT.md) for current routes, signed image URLs, setup and tests. The incremental implementation notes below include superseded product behavior.

Secrets are loaded only from server/.env. Never place database or S3 credentials in EXPO_PUBLIC variables.

Verified: PostgreSQL connection and S3 ListBuckets. The supplied storage branch uses the assets bucket. Setup creates only the marketplace schema/tables and the named bucket, preserving neon_auth.

1. npm --prefix server install
2. Set server/.env values, including AWS_S3_BUCKET and allowed browser CORS_ORIGINS.
3. npm run server:setup
4. npm run server
5. Set EXPO_PUBLIC_API_URL in root .env to the HTTPS server URL (or computer LAN address and port 3001 for local phone testing).
6. Restart Expo. Register a seller, upload product photos, save a product; sign in as a buyer to retrieve shared listings.

Without EXPO_PUBLIC_API_URL, existing local preview behavior remains available. Cloud products are retrieved every 15 seconds while a catalog is open. Product listing and image responses require login. Because direct signed downloads returned 403, the authenticated API reads private images server-side and embeds them as data URLs. This is functional for small catalogs; paginated authenticated image delivery is needed before scaling. Email/password account creation and login forward to Neon Auth; this API issues seven-day opaque sessions after a successful Neon login. Role and profile are in marketplace.profiles. Login selects the role registered for that email. Configure Neon trusted origins/email verification for the deployed application.

Scope: new product creation and customer catalog, registration/login and profile photos. Existing device-local products are not migrated automatically. Seller inventory editing and auctions remain local and are not yet synchronized with these database records. Neon Data API and realtime URLs are not used by this server. Deploy behind HTTPS with request rate limiting before public use. Clearing app data no longer removes successfully published database products.


Neon Auth requires an Origin header for server-to-server registration and login. NEON_AUTH_ORIGIN defaults to http://localhost:3001, supported by the current Neon allow_localhost configuration. For deployment, set it to your trusted HTTPS application origin and add that origin in Neon Auth settings. Upstream error codes are logged without email, passwords or tokens. Sessions are issued only if Neon returned an authenticated token.


## Required email OTP

Registration and password login return only a short-lived challenge. The app opens a six-digit OTP dialog. Neon sends a sign-in OTP to the entered account email. Only a successful Neon OTP verification for that exact user issues an app session with otp_verified=true. Previously issued sessions cannot access the API after this migration. Challenges expire after ten minutes, verification allows five attempts, resend is limited to once per minute, and successful verification consumes the challenge. OTP delivery and code expiry are managed by Neon. Check spam folders; mailbox delivery must be confirmed with a real user inbox.


Existing-account registration retries resume an email OTP challenge for the original profile and role. They do not attempt password login with a new registration password, overwrite a password, or change the original profile. Actual password login still rejects incorrect credentials. No app session is issued until OTP verification succeeds.


## Current sign-in behavior: email only

Registration and login now use email plus a Neon sign-in OTP; passwords are not collected or checked. A verified email may enter either customer or seller mode. New marketplace profiles are created only after successful OTP verification; existing names/photos are retained. The requested mode is bound to the challenge and the resulting session, so customer sessions cannot call seller APIs. This replaces earlier password/role-mismatch behavior described above. The same-email integration check uses an isolated server with mocked Neon delivery; real inbox receipt must be checked by the user.


Password fields restored: registration includes password confirmation, login checks the salted scrypt hash once enrolled, and OTP remains mandatory. Existing email-only accounts enroll a hash after successful OTP; retrying registration for an enrolled account does not overwrite its password. Buyer/seller sessions still share the verified email.


Password login accepts the locally enrolled scrypt password and also checks Neon Auth for older verified accounts whose credentials predate the marketplace password hash. A verified legacy Neon account is linked to its existing profile ID and receives the same marketplace session. Existing email OTP sign-in remains available for accounts without an enrolled password.
