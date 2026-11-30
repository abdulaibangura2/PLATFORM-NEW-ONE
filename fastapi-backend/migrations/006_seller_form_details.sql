-- Persist existing wizard declarations without changing approval or verifying identity.
ALTER TABLE marketplace.seller_applications ADD COLUMN IF NOT EXISTS bank_name text NOT NULL DEFAULT '';
ALTER TABLE marketplace.seller_applications ADD COLUMN IF NOT EXISTS account_holder text NOT NULL DEFAULT '';
ALTER TABLE marketplace.seller_applications ADD COLUMN IF NOT EXISTS identity_declared boolean NOT NULL DEFAULT false;
ALTER TABLE marketplace.seller_applications ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
