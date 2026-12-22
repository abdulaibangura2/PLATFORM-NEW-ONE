-- Existing approved sellers already supplied a Sierra Leone phone during
-- onboarding. Make Orange Money the default payout destination for them.
INSERT INTO marketplace.seller_payout_settings(seller_id,provider_id)
SELECT p.user_id,'m17'
FROM marketplace.profiles p
JOIN marketplace.seller_applications a ON a.user_id=p.user_id
WHERE a.status='approved'
  AND p.phone ~ '^\\+?232[[:space:]-]?[0-9]{8}$'
ON CONFLICT(seller_id) DO NOTHING;
