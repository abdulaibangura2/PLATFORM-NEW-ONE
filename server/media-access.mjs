// Snapshot images remain viewable when an auction reserves the final sale unit.
export const MEDIA_ACCESS_SQL = `SELECT DISTINCT jsonb_array_elements_text(p.images) AS key FROM marketplace.products p
 WHERE p.images ?| $2::text[] AND ((p.status='published' AND p.stock>0 AND p.listing_type='sale') OR p.seller_id=$1
 OR EXISTS(SELECT 1 FROM marketplace.role_assignments WHERE user_id=$1 AND role='admin'))
 UNION SELECT DISTINCT jsonb_array_elements_text(a.product_snapshot->'images') AS key FROM marketplace.auctions a
 WHERE (a.product_snapshot->'images') ?| $2::text[] AND (a.status IN ('published','closed') OR a.seller_id=$1
 OR EXISTS(SELECT 1 FROM marketplace.role_assignments WHERE user_id=$1 AND role='admin'))
 UNION SELECT p.photo AS key FROM marketplace.profiles p
 WHERE p.photo = ANY($2::text[])
 AND (EXISTS(SELECT 1 FROM marketplace.role_assignments WHERE user_id=$1 AND role='admin')
 OR EXISTS(SELECT 1 FROM marketplace.auction_bids b JOIN marketplace.auctions a ON a.id=b.auction_id
 WHERE b.bidder_id=p.user_id AND a.status IN ('published','closed')))`;
