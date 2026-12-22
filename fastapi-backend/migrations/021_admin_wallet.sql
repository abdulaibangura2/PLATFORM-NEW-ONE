CREATE TABLE IF NOT EXISTS marketplace.admin_wallet_withdrawals (
 id uuid PRIMARY KEY, provider_id text NOT NULL CHECK(provider_id IN ('m17','m18')),
 phone text NOT NULL, amount numeric(20,2) NOT NULL CHECK(amount>0),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','failed','review')),
 monime_payout_id text UNIQUE, reference text NOT NULL UNIQUE, failure_code text,
 actual_fee numeric(20,2), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
