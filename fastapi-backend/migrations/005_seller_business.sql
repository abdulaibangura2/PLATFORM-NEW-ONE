-- Preserve approval status while storing existing business form fields.
ALTER TABLE marketplace.seller_applications ADD COLUMN IF NOT EXISTS shop_name text NOT NULL DEFAULT '';
ALTER TABLE marketplace.seller_applications ADD COLUMN IF NOT EXISTS shop_address text NOT NULL DEFAULT '';
