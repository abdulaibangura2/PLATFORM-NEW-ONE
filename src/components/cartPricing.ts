type PricedItem = {
  quantity: number;
  product: { amount: number; deliveryFee?: number };
};

// Prices are rounded in minor currency units before applying the order discount.
export function calculateCartPricing(items: PricedItem[]) {
  const active = items.filter(item => Number.isSafeInteger(item.quantity) && item.quantity > 0);
  const count = active.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalCents = active.reduce((sum, item) => sum + Math.round(item.product.amount * 100) * item.quantity, 0);
  const discountPercent = count >= 5 ? 10 : count >= 3 ? 5 : 0;
  const discountCents = Math.round(subtotalCents * discountPercent / 100);
  // One delivery charge per listing, regardless of the number of units.
  // Listings without a configured fee retain the previous standard fee.
  const deliveryCents = active.reduce((sum, item) => sum + Math.round((item.product.deliveryFee ?? 50000) * 100), 0);
  return {
    count,
    subtotal: subtotalCents / 100,
    discountPercent,
    discount: discountCents / 100,
    deliveryFee: deliveryCents / 100,
    total: (subtotalCents - discountCents + deliveryCents) / 100
  };
}
