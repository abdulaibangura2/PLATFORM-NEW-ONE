-- Keep the seller's entered price, then derive the customer price from condition.
-- Existing listings receive the same one-time condition-based adjustment.
ALTER TABLE marketplace.products
  ADD COLUMN IF NOT EXISTS original_price numeric(18,2),
  ADD COLUMN IF NOT EXISTS discount_percent numeric(5,2) NOT NULL DEFAULT 0
    CHECK (discount_percent BETWEEN 0 AND 100);

UPDATE marketplace.products
SET original_price = price,
    discount_percent = CASE condition
      WHEN 'Used' THEN 20.00
      WHEN 'Refurbished' THEN 10.00
      ELSE 0.00
    END,
    price = round(price * (100 - CASE condition
      WHEN 'Used' THEN 20.00
      WHEN 'Refurbished' THEN 10.00
      ELSE 0.00
    END) / 100, 2)
WHERE original_price IS NULL;

ALTER TABLE marketplace.products ALTER COLUMN original_price SET NOT NULL;
