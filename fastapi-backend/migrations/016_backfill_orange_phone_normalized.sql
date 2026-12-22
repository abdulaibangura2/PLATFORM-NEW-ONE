-- Backfill using normalized digits so formatted phones such as +232 76xxxxxx
-- are accepted without changing the stored account phone.
INSERT INTO marketplace.seller_payout_settings(seller_id,provider_id)
SELECT p.user_id,'m17'
FROM marketplace.profiles p
JOIN marketplace.seller_applications a ON a.user_id=p.user_id
WHERE a.status='approved'
  AND regexp_replace(COALESCE(p.phone,''),'[^0-9]','','g') ~ '^232[0-9]{8}$'
ON CONFLICT(seller_id) DO NOTHING;
