ALTER TABLE marketplace.monime_payouts DROP CONSTRAINT IF EXISTS monime_payouts_status_check;
ALTER TABLE marketplace.monime_payouts ADD CONSTRAINT monime_payouts_status_check
 CHECK(status IN ('held','queued','pending','processing','completed','failed','review'));
ALTER TABLE marketplace.monime_checkouts ADD COLUMN IF NOT EXISTS payment_code_id text;
ALTER TABLE marketplace.monime_checkouts ADD COLUMN IF NOT EXISTS payment_code text;
