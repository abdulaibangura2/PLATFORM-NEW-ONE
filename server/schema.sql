CREATE SCHEMA IF NOT EXISTS marketplace;
CREATE TABLE IF NOT EXISTS marketplace.profiles (
 user_id text PRIMARY KEY, name text NOT NULL, email text NOT NULL,
 role text NOT NULL CHECK (role IN ('customer','seller')), business_name text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '', photo text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS marketplace.sessions (
 token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES marketplace.profiles(user_id), expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS marketplace.products (
 id uuid PRIMARY KEY, seller_id text NOT NULL REFERENCES marketplace.profiles(user_id), name text NOT NULL, category text NOT NULL,
 price bigint NOT NULL CHECK(price > 0), stock integer NOT NULL CHECK(stock >= 0), delivery_fee bigint NOT NULL DEFAULT 0 CHECK(delivery_fee >= 0),
 condition text NOT NULL, description text NOT NULL DEFAULT '', images jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE marketplace.sessions ADD COLUMN IF NOT EXISTS otp_verified boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS marketplace.otp_challenges (
 token_hash text PRIMARY KEY,
 user_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 email text NOT NULL,
 expires_at timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 0,
 last_sent_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE marketplace.otp_challenges ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE marketplace.otp_challenges ADD COLUMN IF NOT EXISTS account_role text NOT NULL DEFAULT 'customer';
ALTER TABLE marketplace.otp_challenges ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '';
ALTER TABLE marketplace.otp_challenges ADD COLUMN IF NOT EXISTS business_name text NOT NULL DEFAULT '';
ALTER TABLE marketplace.otp_challenges ADD COLUMN IF NOT EXISTS phone text NOT NULL DEFAULT '';
ALTER TABLE marketplace.sessions ADD COLUMN IF NOT EXISTS account_role text;

ALTER TABLE marketplace.profiles ADD COLUMN IF NOT EXISTS password_hash text NOT NULL DEFAULT '';
ALTER TABLE marketplace.otp_challenges ADD COLUMN IF NOT EXISTS password_hash text NOT NULL DEFAULT '';
