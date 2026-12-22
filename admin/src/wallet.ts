export type WalletSummary = {
  platform_commission: string;
  delivery_fees: string;
  gross_platform_commission?: string;
  gross_delivery_fees?: string;
  total_revenue: string;
  withdrawn: string;
  reserved?: string;
  available: string;
};

export function walletAvailableParts(summary: WalletSummary) {
  const available = Math.max(0, Number(summary.available) || 0);
  const commission = Number(summary.gross_platform_commission ?? summary.platform_commission) || 0;
  const delivery = Number(summary.gross_delivery_fees ?? summary.delivery_fees) || 0;
  const grossTotal = commission + delivery;
  if (!grossTotal) return { commission: 0, delivery: 0, total: available };
  const availableCommission = Math.round((commission * available / grossTotal) * 100) / 100;
  return { commission: availableCommission, delivery: Math.round((available - availableCommission) * 100) / 100, total: available };
}
