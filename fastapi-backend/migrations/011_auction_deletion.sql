ALTER TABLE marketplace.auctions ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
