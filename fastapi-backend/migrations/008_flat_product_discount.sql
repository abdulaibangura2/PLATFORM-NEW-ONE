-- Normalize every product to the same 10% discount from its preserved original price.
UPDATE marketplace.products
SET price = round(original_price * 0.90, 2),
    discount_percent = 10.00
WHERE original_price IS NOT NULL
  AND (discount_percent <> 10.00 OR price <> round(original_price * 0.90, 2));
