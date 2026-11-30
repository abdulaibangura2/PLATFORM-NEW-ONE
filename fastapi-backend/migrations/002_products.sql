-- Preserve all product IDs and existing whole-unit prices. No rows are deleted.
ALTER TABLE marketplace.products ALTER COLUMN price TYPE numeric(18,2) USING price::numeric;
ALTER TABLE marketplace.products ALTER COLUMN delivery_fee TYPE numeric(18,2) USING delivery_fee::numeric;
ALTER TABLE marketplace.products ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '';
ALTER TABLE marketplace.products ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'published'
 CHECK (status IN ('published','hidden','archived'));
ALTER TABLE marketplace.products ADD COLUMN IF NOT EXISTS listing_type text NOT NULL DEFAULT 'sale'
 CHECK (listing_type IN ('sale','auction'));
ALTER TABLE marketplace.products ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS products_catalog_idx ON marketplace.products(status,created_at DESC,id);
CREATE INDEX IF NOT EXISTS products_owner_idx ON marketplace.products(seller_id,created_at DESC,id);
