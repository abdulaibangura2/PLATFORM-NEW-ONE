type CartLine = { productId: string; quantity: number; product: { priceExact: string; deliveryFee?: number } };

export function cartSellerTotals(items: CartLine[], pending: Record<string, number> = {}) {
  const cents = (value: string) => {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  };
  const decimal = (value: bigint) => `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
  let subtotal = 0n, delivery = 0n, count = 0;
  for (const item of items) {
    const quantity = pending[item.productId] ?? item.quantity;
    if (quantity <= 0) continue;
    count += quantity;
    subtotal += cents(item.product.priceExact) * BigInt(quantity);
    // Charge the seller delivery fee for each unit, matching checkout.
    const fee = item.product.deliveryFee;
    if (fee != null && Number.isFinite(fee) && fee > 0) delivery += cents(fee.toFixed(2)) * BigInt(quantity);
  }
  return { count, subtotal: decimal(subtotal), deliveryFee: decimal(delivery), total: decimal(subtotal + delivery) };
}
