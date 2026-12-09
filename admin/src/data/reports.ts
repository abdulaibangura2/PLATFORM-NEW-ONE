import { api } from '../api';

type Amount = string | number;
export type ReportItem = { product?: { listing_type?: string }; subtotal: Amount };
export type ReportSeller = { status: string; subtotal: Amount; delivery_fee: Amount; delivery_discount: Amount; commission: Amount; items: ReportItem[] };
export type ReportOrder = { id: string; status: string; payment_status: string; created_at: string; address: { name: string }; sellers: ReportSeller[] };
type OrderPage = { items: ReportOrder[]; total: number };

export async function getReportOrders(signal?: AbortSignal): Promise<ReportOrder[]> {
  const rows = new Map<string, ReportOrder>();
  let offset = 0;
  let expected: number | undefined;
  do {
    const page = await api<OrderPage>(`/admin/orders?limit=100&offset=${offset}`, { signal });
    if (!Array.isArray(page.items) || !Number.isSafeInteger(page.total) || page.total < 0 ||
        (expected !== undefined && expected !== page.total)) {
      throw new Error('Order records changed while loading. Refresh reports to retry.');
    }
    expected = page.total;
    for (const order of page.items) {
      if (rows.has(order.id)) throw new Error('Order pages overlap. Refresh reports to retry.');
      rows.set(order.id, order);
    }
    offset += page.items.length;
    if ((!page.items.length && offset < expected) || offset > expected) {
      throw new Error('Order data is incomplete. Refresh reports to retry.');
    }
  } while (offset < expected);
  return [...rows.values()];
}

export const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// Sum server decimal amounts in minor units so every report view agrees to the cent.
function cents(value: Amount): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(String(value))) throw new Error('A recorded report amount is invalid.');
  const [whole, fraction = ''] = String(value).split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(result)) throw new Error('A recorded report amount is too large.');
  return result;
}

export function buildReport(orders: ReportOrder[], from: string, to: string) {
  const days = new Map<string, number>();
  const types = new Map<string, number>();
  const paid = orders.filter(order => {
    const day = localDate(new Date(order.created_at));
    return order.payment_status === 'paid' && order.status !== 'cancelled' && (!from || day >= from) && (!to || day <= to);
  }).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).map(order => {
    let goods = 0, delivery = 0, commission = 0;
    for (const seller of order.sellers.filter(seller => seller.status !== 'cancelled')) {
      const subtotal = cents(seller.subtotal);
      goods += subtotal;
      delivery += cents(seller.delivery_fee) - cents(seller.delivery_discount);
      commission += cents(seller.commission);
      let itemTotal = 0;
      for (const item of seller.items) {
        const value = cents(item.subtotal);
        const type = item.product?.listing_type || 'unknown';
        types.set(type, (types.get(type) ?? 0) + value);
        itemTotal += value;
      }
      if (itemTotal > subtotal) throw new Error('Order item totals do not match the recorded goods amount.');
      if (itemTotal < subtotal) types.set('unknown', (types.get('unknown') ?? 0) + subtotal - itemTotal);
    }
    const day = localDate(new Date(order.created_at));
    days.set(day, (days.get(day) ?? 0) + goods);
    return { ...order, goods: goods / 100, delivery: delivery / 100, commission: commission / 100 };
  });
  return {
    paid,
    goodsSales: [...days.values()].reduce((sum, value) => sum + value, 0) / 100,
    deliveryFees: paid.reduce((sum, order) => sum + Math.round(order.delivery * 100), 0) / 100,
    commission: paid.reduce((sum, order) => sum + Math.round(order.commission * 100), 0) / 100,
    salesByDay: [...days].map(([day, value]) => ({ day, value: value / 100 })),
    purchaseTypes: [...types].map(([type, value]) => ({ type, value: value / 100 })),
  };
}
