ALTER TABLE marketplace.order_sellers DROP CONSTRAINT IF EXISTS order_sellers_check1;
ALTER TABLE marketplace.order_sellers DROP CONSTRAINT IF EXISTS order_sellers_seller_earnings_check;
ALTER TABLE marketplace.order_sellers ADD CONSTRAINT order_sellers_seller_earnings_check
 CHECK (seller_earnings = CASE WHEN buyer_funded_fees THEN subtotal ELSE subtotal-commission END);
