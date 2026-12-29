ALTER TABLE marketplace.admin_wallet_withdrawals
  DROP CONSTRAINT IF EXISTS admin_wallet_withdrawals_status_check;

ALTER TABLE marketplace.admin_wallet_withdrawals
  ADD CONSTRAINT admin_wallet_withdrawals_status_check
  CHECK(status IN ('pending','processing','completed','failed','review','cancelled'));

UPDATE marketplace.admin_wallet_withdrawals
SET status='cancelled',
    failure_code=COALESCE(failure_code, 'archived_review'),
    updated_at=now()
WHERE status='review';
