ALTER TABLE marketplace.admin_wallet_withdrawals
    ADD COLUMN IF NOT EXISTS next_check_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS admin_wallet_withdrawals_reconcile_idx
    ON marketplace.admin_wallet_withdrawals(status, next_check_at)
    WHERE status IN ('pending','processing');
