import { TransactionReceipt } from '../components/TransactionReceipt';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, CircleX, CreditCard, Download, Search } from 'lucide-react';
import { api } from '../api';
import { AdminNotifications } from '../components/AdminNotifications';
import { MetricValue } from '../components/MetricValue';
import { MonimeSettlements } from '../components/MonimeSettlements';
import { WalletSummary, walletAvailableParts } from '../wallet';

type PaymentOrder = {
  id: string;
  status: string;
  payment_status: string;
  address: { name: string };
  created_at: string;
  subtotal: string;
  delivery_fee: string;
  total: string;
  charge_total?: string;
  sellers: { seller_id: string; seller_name: string; pending_commission: string; pending_earnings: string; items?: unknown[] }[];
};
type PaymentOrderPage = { items: PaymentOrder[]; total: number };

async function getPaymentOrders(signal?: AbortSignal): Promise<PaymentOrder[]> {
  const first = await api<PaymentOrderPage>('/admin/orders?limit=100&offset=0', { signal });
  const orders = [...first.items];
  for (let offset = first.items.length; offset < first.total; offset += 100) {
    const page = await api<PaymentOrderPage>(`/admin/orders?limit=100&offset=${offset}`, { signal });
    if (!page.items.length) throw new Error('Order data is incomplete. Refresh to try again.');
    orders.push(...page.items);
  }
  return orders.filter(order => order.payment_status === 'paid');
}

const money = (value: string | number) => `NLE ${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const amount = (order: PaymentOrder, key: 'pending_commission' | 'pending_earnings') => key === 'pending_commission' && order.payment_status !== 'paid' ? 0 : order.sellers.reduce((sum, seller) => sum + Number(seller[key] || 0), 0);
const paymentLabel = (order: PaymentOrder) => order.payment_status === 'paid' ? 'Paid order record' : order.payment_status;

function exportCsv(rows: PaymentOrder[]) {
  const quote = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const lines = [
    ['Order ID', 'Buyer', 'Goods', 'Delivery', 'Total', 'Commission recorded', 'Seller share recorded', 'Payment status', 'Payment mode', 'Order date'],
    ...rows.map(order => [order.id, order.address.name, order.subtotal, order.delivery_fee, (order.charge_total ?? order.total), amount(order, 'pending_commission'), amount(order, 'pending_earnings'), order.payment_status, paymentLabel(order), order.created_at])
  ].map(row => row.map(quote).join(','));
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'payment-order-records.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export function Payments() {
  const [receiptId, setReceiptId] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const query = useQuery({ queryKey: ['admin-payment-orders'], queryFn: ({ signal }) => getPaymentOrders(signal), refetchInterval: 30000 });
  const walletQuery = useQuery({ queryKey: ['admin-wallet'], queryFn: () => api<{ summary: WalletSummary }>('/admin/wallet'), refetchInterval: 30000 });
  const orders = query.data ?? [];
  const filtered = useMemo(() => orders.filter(order => {
    const term = search.trim().toLowerCase();
    const matches = !term || order.id.toLowerCase().includes(term) || order.address.name.toLowerCase().includes(term) || order.sellers.some(seller => seller.seller_name.toLowerCase().includes(term));
    const statusMatch = status === 'all' || (status === 'awaiting' ? order.status !== 'cancelled' && ['unpaid', 'pending'].includes(order.payment_status.toLowerCase()) : status === 'commission' ? amount(order, 'pending_commission') > 0 : order.payment_status.toLowerCase() === status);
    return matches && statusMatch;
  }), [orders, search, status]);
  const paid = orders.filter(order => order.payment_status === 'paid').length;
  const unpaid = orders.filter(order => order.status !== 'cancelled' && ['unpaid', 'pending'].includes(order.payment_status)).length;
  const failed = orders.filter(order => order.payment_status === 'failed').length;
  const commissions = orders.reduce((sum, order) => sum + amount(order, 'pending_commission'), 0);
  const walletParts = walletQuery.data ? walletAvailableParts(walletQuery.data.summary) : null;
  const cards = [
    { label: 'Successful Payment', value: query.isError ? 'Unavailable' : paid.toLocaleString('en-US'), icon: CreditCard, tone: 'green', filter: 'paid', note: 'Includes historical payment records' },
    { label: 'Pending Payments', value: query.isError ? 'Unavailable' : unpaid.toLocaleString('en-US'), icon: CalendarClock, tone: 'amber', filter: 'awaiting', note: 'Unpaid and pending payments' },
    { label: 'Failed Payments', value: query.isError ? 'Unavailable' : failed.toLocaleString('en-US'), icon: CircleX, tone: 'red', filter: 'failed', note: 'Payments recorded as failed' },
    { label: 'Platform Commission', value: walletQuery.isError ? 'Unavailable' : walletParts ? money(walletParts.commission) : '—', icon: CheckCircle2, tone: 'purple', filter: 'commission', note: 'Matches the Platform Wallet balance' }
  ];
  return <div className="payments-page orders-page">
    <header className="orders-topbar"><div className="orders-topbar-title"><span>Payment Records</span></div><div className="payments-topbar-actions"><button className="secondary-button" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh</button><AdminNotifications /></div></header>
    <header className="orders-heading"><h1>Payment Records</h1><p>Track buyer payments, seller payouts and platform fees.</p></header>
    <MonimeSettlements/><section className="payments-summary" aria-label="Payment summary">{cards.map(({ label, value, icon: Icon, tone, filter, note }) => <button type="button" className={`payments-summary-card tone-${tone}`} key={label} aria-pressed={status === filter} aria-label={`${label}: ${value}. ${note}`} onClick={() => { setStatus(filter); document.querySelector('.payments-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><span className="payments-summary-icon"><Icon size={23} /></span><span className="payments-summary-copy"><span className="payments-summary-label">{label}</span><strong className={value === 'Unavailable' ? 'is-unavailable' : ''}><MetricValue value={value} loading={query.isPending} /></strong><span className="payments-summary-note">{note}</span></span></button>)}</section>
    <section className="orders-list payments-list" aria-label="Payment records"><div className="orders-toolbar"><h2>Order Payment Records</h2><label className="orders-search"><Search size={19} /><input aria-label="Search payment or order ID" placeholder="Search payment or order ID" value={search} onChange={event => setSearch(event.target.value)} /></label><label className="orders-filter"><span className="sr-only">Filter payment status</span><select value={status} onChange={event => setStatus(event.target.value)}><option value="all">All statuses</option><option value="paid">Paid</option><option value="awaiting">Awaiting payment (unpaid and pending)</option><option value="unpaid">Unpaid</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="refunded">Refunded</option><option value="commission">Commission recorded</option></select></label><button className="secondary-button payments-export" disabled={!filtered.length} onClick={() => exportCsv(filtered)}><Download size={16} />Export CSV</button></div>
      {query.isPending ? <p className="loading-text" role="status">Loading payment order records...</p> : query.isError ? <div className="empty-state" role="alert"><p>Could not load order payment records: {query.error.message}</p><button className="secondary-button" onClick={() => void query.refetch()}>Retry</button></div> : <><div className="table-scroll orders-table-scroll"><table className="orders-table payments-table"><thead><tr><th>Order</th><th>Buyer</th><th>Goods</th><th>Delivery</th><th>Total</th><th>Commission</th><th>Seller Share</th><th>Payment Record</th></tr></thead><tbody>{filtered.map(order => <tr key={order.id}><td><span className="payment-order-id">Order {order.id.slice(0, 8).toUpperCase()}</span><span className="payment-order-date">{new Date(order.created_at).toLocaleString()}</span></td><td>{order.address.name}</td><td>{money(order.subtotal)}</td><td>{money(order.delivery_fee)}</td><td>{money(order.charge_total ?? order.total)}</td><td>{money(amount(order, 'pending_commission'))}</td><td>{money(amount(order, 'pending_earnings'))}</td><td><span className={`payment-status ${order.payment_status === 'paid' ? 'paid' : 'unpaid'}`}><i />{paymentLabel(order)}</span>{order.payment_status === 'paid' && <button className="secondary-button" onClick={() => setReceiptId(order.id)}>See receipt</button>}</td></tr>)}</tbody></table></div>{!filtered.length && <div className="empty-state"><p>No order payment records match these filters.</p></div>}<div className="orders-footer"><span>{filtered.length} of {orders.length} order records</span></div></>}
    </section>
    {receiptId && <TransactionReceipt orderId={receiptId} onClose={() => setReceiptId('')} />}
  </div>;
}
