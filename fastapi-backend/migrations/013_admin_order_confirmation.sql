-- Preserve existing orders; new paid orders await administrator confirmation.
ALTER TABLE marketplace.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE marketplace.orders ADD CONSTRAINT orders_status_check
 CHECK (status IN ('pending_payment','pending_confirmation','confirmed','processing','shipped','delivered','cancelled'));
ALTER TABLE marketplace.order_sellers DROP CONSTRAINT IF EXISTS order_sellers_status_check;
ALTER TABLE marketplace.order_sellers ADD CONSTRAINT order_sellers_status_check
 CHECK (status IN ('pending_payment','pending_confirmation','confirmed','processing','shipped','delivered','cancelled'));
ALTER TABLE marketplace.orders ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
ALTER TABLE marketplace.orders ADD COLUMN IF NOT EXISTS confirmed_by text;
