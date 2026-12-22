-- Preserve legacy receipts; only Monime-funded groups use buyer-funded fees.
ALTER TABLE marketplace.order_sellers ADD COLUMN IF NOT EXISTS buyer_funded_fees boolean NOT NULL DEFAULT false;
ALTER TABLE marketplace.order_sellers DROP CONSTRAINT IF EXISTS order_sellers_seller_earnings_check;
ALTER TABLE marketplace.order_sellers ADD CONSTRAINT order_sellers_seller_earnings_check
 CHECK (seller_earnings = CASE WHEN buyer_funded_fees THEN subtotal ELSE subtotal-commission END);

CREATE TABLE IF NOT EXISTS marketplace.seller_payout_settings (
 seller_id text PRIMARY KEY REFERENCES marketplace.profiles(user_id),
 provider_id text NOT NULL CHECK(provider_id IN ('m17','m18')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS marketplace.monime_checkouts (
 id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES marketplace.orders(id),
 status text NOT NULL DEFAULT 'creating' CHECK(status IN ('creating','pending','completed','expired','cancelled','review')),
 session_id text UNIQUE, redirect_url text,
 space_id text NOT NULL, request jsonb NOT NULL, breakdown jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 next_check_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS monime_one_active_checkout ON marketplace.monime_checkouts(order_id)
 WHERE status NOT IN ('expired','cancelled');
CREATE TABLE IF NOT EXISTS marketplace.monime_payouts (
 id uuid PRIMARY KEY, checkout_id uuid NOT NULL REFERENCES marketplace.monime_checkouts(id),
 order_id uuid NOT NULL REFERENCES marketplace.orders(id), seller_id text NOT NULL,
 request jsonb NOT NULL, amount numeric(20,2) NOT NULL CHECK(amount>0),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','pending','processing','completed','failed','review')),
 payout_id text UNIQUE, failure_code text, actual_fee numeric(20,2),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 next_check_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(checkout_id,seller_id),
 FOREIGN KEY(order_id,seller_id) REFERENCES marketplace.order_sellers(order_id,seller_id)
);
CREATE TABLE IF NOT EXISTS marketplace.monime_webhook_events (
 id text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now()
);
