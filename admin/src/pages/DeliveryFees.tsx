import { useMemo, useState } from 'react';
import { Banknote, CalendarClock, MapPin } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { MetricValue } from '../components/MetricValue';
import { AdminNotifications } from '../components/AdminNotifications';
import { WalletSummary, walletAvailableParts } from '../wallet';

type DeliveryPolicyData = { active: boolean; zones: { name: string; areas: string[]; fee: string | number; discount_eligible: boolean }[] };
type DeliveryOrder = { id: string; status: string; payment_status: string; created_at: string; delivery_fee: string | number; address: { name: string; area: string } };
type DeliveryOrderPage = { items: DeliveryOrder[]; total: number };
async function getDeliveryOrders(): Promise<DeliveryOrder[]> {
  const first = await api<DeliveryOrderPage>('/admin/orders?limit=100&offset=0');
  const orders = [...first.items];
  for (let offset = first.items.length; offset < first.total; offset += 100) {
    const page = await api<DeliveryOrderPage>(`/admin/orders?limit=100&offset=${offset}`);
    if (!page.items.length) throw new Error('Delivery order data is incomplete. Refresh to try again.');
    orders.push(...page.items);
  }
  return orders;
}
const money = (amount: number) => `NLE ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const isPaid = (order: DeliveryOrder) => String(order.payment_status || '').toLowerCase() === 'paid';

export function DeliveryFees() {
  const [filter, setFilter] = useState<'all' | 'paid'>('all');
  const policy = useQuery({ queryKey: ['delivery-policy'], queryFn: () => api<DeliveryPolicyData>('/admin/delivery-policy'), staleTime: 20000, refetchInterval: 30000 });
  const ordersQuery = useQuery({ queryKey: ['admin-delivery-orders'], queryFn: getDeliveryOrders, staleTime: 20000, refetchInterval: 30000 });
  const walletQuery = useQuery({ queryKey: ['admin-wallet'], queryFn: () => api<{ summary: WalletSummary }>('/admin/wallet'), refetchInterval: 30000 });
  const orders = ordersQuery.data ?? [];
  const collected = orders.filter(isPaid).reduce((sum, order) => sum + Number(order.delivery_fee || 0), 0);
  const walletParts = walletQuery.data ? walletAvailableParts(walletQuery.data.summary) : null;
  const zones = policy.data?.zones ?? [];
  const orderAreas = new Set(orders.map(order => order.address.area?.trim().toLowerCase()).filter(Boolean));
  const activeZoneCount = zones.length || orderAreas.size;
  const filteredOrders = useMemo(() => orders.filter(isPaid), [orders, filter]);
  const metrics = [
    { label: 'Order delivery areas', value: policy.isPending || ordersQuery.isPending ? '—' : policy.isError && ordersQuery.isError ? 'Unavailable' : activeZoneCount.toLocaleString('en-US'), icon: MapPin, tone: 'green', key: 'zones' },
    { label: 'Delivery fees collected', value: walletQuery.isError ? 'Unavailable' : walletParts ? money(walletParts.delivery) : '—', icon: Banknote, tone: 'green', key: 'paid' },
    { label: 'Pending delivery fees', value: 'NLE 0.00', icon: CalendarClock, tone: 'amber', key: 'pending' }
  ];
  return <div className="delivery-fees-page"><header className="orders-topbar"><div className="orders-topbar-title"><span>Delivery Fees</span></div><div className="dashboard-topbar-actions"><AdminNotifications /></div></header><header className="page-heading delivery-fees-heading"><div><h1>Delivery Fees Management</h1><p>Successful paid order delivery charges.</p></div></header><section className="delivery-fees-summary" aria-label="Delivery fee summary">{metrics.map(({ label, value, icon: Icon, tone, key }) => <button type="button" key={key} className={`delivery-fees-card tone-${tone} ${filter === key ? 'is-selected' : ''}`} onClick={() => { if (key === 'paid') setFilter('paid'); document.getElementById('delivery-transactions')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><span className="delivery-fees-icon"><Icon size={22} /></span><span className="delivery-fees-copy"><span>{label}</span><strong><MetricValue value={value} loading={(key === 'zones' && (policy.isPending || ordersQuery.isPending)) || (key === 'paid' && ordersQuery.isPending)} /></strong></span></button>)}</section><section id="delivery-transactions" className="panel delivery-transactions-panel"><div className="delivery-zone-header"><div><h2>Order Delivery Fees</h2><p>Successful paid orders only.</p></div><div className="delivery-filter-tabs" aria-label="Filter delivery fees"><button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All paid</button><button type="button" className={filter === 'paid' ? 'active' : ''} onClick={() => setFilter('paid')}>Paid</button></div></div>{ordersQuery.isPending ? <p className="loading-text" role="status">Loading delivery order records...</p> : ordersQuery.isError ? <div className="empty-state" role="alert"><p>Could not load delivery order records.</p><button className="secondary-button" onClick={() => void ordersQuery.refetch()}>Retry</button></div> : <div className="table-scroll"><table className="delivery-fees-table"><thead><tr><th>Order</th><th>Buyer</th><th>Delivery Area</th><th>Delivery Fee</th><th>Payment Status</th><th>Order Date</th></tr></thead><tbody>{filteredOrders.map(order => <tr key={order.id}><td>{order.id.slice(0, 8).toUpperCase()}</td><td>{order.address.name}</td><td>{order.address.area || 'Not provided'}</td><td>{money(Number(order.delivery_fee))}</td><td><span className="delivery-zone-status active"><i />Paid</span></td><td>{new Date(order.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!filteredOrders.length && <p className="delivery-fees-empty">No successful paid delivery fees found.</p>}</div>}</section></div>;
}
