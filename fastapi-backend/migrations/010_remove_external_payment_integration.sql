-- Remove provider-only records and order metadata after external checkout support was retired.
-- Orders and their recorded payment statuses remain intact.
DROP TABLE IF EXISTS marketplace.monime_payouts;
DROP TABLE IF EXISTS marketplace.monime_admin_destination;

ALTER TABLE IF EXISTS marketplace.orders
  DROP COLUMN IF EXISTS monime_checkout_key,
  DROP COLUMN IF EXISTS monime_checkout_session_id,
  DROP COLUMN IF EXISTS monime_order_number;
