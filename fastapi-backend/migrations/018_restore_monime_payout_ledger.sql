-- Repair older deployments whose migration ledger was advanced without creating payout tables.
CREATE TABLE IF NOT EXISTS marketplace.monime_payouts (
 id uuid PRIMARY KEY, checkout_id uuid NOT NULL REFERENCES marketplace.monime_checkouts(id),
 order_id uuid NOT NULL REFERENCES marketplace.orders(id), seller_id text NOT NULL,
 request jsonb NOT NULL, amount numeric(20,2) NOT NULL CHECK(amount>0),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('held','queued','pending','processing','completed','failed','review')),
 payout_id text UNIQUE, failure_code text, actual_fee numeric(20,2),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 next_check_at timestamptz NOT NULL DEFAULT now(), UNIQUE(checkout_id,seller_id),
 FOREIGN KEY(order_id,seller_id) REFERENCES marketplace.order_sellers(order_id,seller_id)
);
ALTER TABLE marketplace.monime_payouts DROP CONSTRAINT IF EXISTS monime_payouts_status_check;
ALTER TABLE marketplace.monime_payouts ADD CONSTRAINT monime_payouts_status_check
 CHECK(status IN ('held','queued','pending','processing','completed','failed','review'));
CREATE TABLE IF NOT EXISTS marketplace.monime_webhook_events (
 id text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now()
);
