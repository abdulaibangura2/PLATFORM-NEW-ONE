import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Banknote, CalendarClock, MapPin, RotateCcw } from 'lucide-react';
import { api } from '../api';
import { MetricValue } from '../components/MetricValue';
import { AdminNotifications } from '../components/AdminNotifications';

type DeliveryPolicyData = { active: boolean; zones: { name: string; areas: string[]; fee: string | number; discount_eligible: boolean }[]; source?: string };
type DeliveryOrder = { id: string; status: string; payment_status: string; created_at: string; delivery_fee: string | number; address: { name: string; area: string } };
type DeliveryOrderPage = { items: DeliveryOrder[]; total: number };

async function getDeliveryOrders(): Promise<DeliveryOrder[]> {
  const first = await api<DeliveryOrderPage>('/admin/orders?limit=100&offset=0');
  const orders = [...first.items];
  for (let offset = first.items.length; offset < first.total; offset += 100) {
    const page = await api<DeliveryOrderPage>(`/admin/orders?limit=100&offset=${offset}`);
    if (!page.items.length) throw new Error('Delivery order data is incomplete. Refresh to retry.');
    orders.push(...page.items);
  }
  return orders;
}

const money = (amount: number) => `NLE ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function DeliveryFees() {
  const [filter, setFilter] = useState<'all' | 'paid' | 'pending' | 'refunded'>('all');
  const policy = useQuery({ queryKey: ['delivery-policy'], queryFn: () => api<DeliveryPolicyData>('/admin/delivery-policy'), staleTime: 20000, refetchInterval: 30000 });
  const ordersQuery = useQuery({ queryKey: ['admin-delivery-orders'], queryFn: getDeliveryOrders, staleTime: 20000, refetchInterval: 30000 });
  const orders = ordersQuery.data ?? [];
  const collected = orders.filter(order => order.payment_status === 'paid').reduce((sum, order) => sum + Number(order.delivery_fee || 0), 0);
  const pending = orders.filter(order => order.payment_status !== 'paid' && order.status !== 'cancelled').reduce((sum, order) => sum + Number(order.delivery_fee || 0), 0);
  const zones = policy.data?.zones ?? [];
  const activeZoneCount = policy.data ? (policy.data.active ? zones.length : 0) : undefined;
  const filteredOrders = useMemo(() => orders.filter(order => {
    if (filter === 'paid') return order.payment_status === 'paid';
    if (filter === 'pending') return order.payment_status !== 'paid' && order.status !== 'cancelled';
    if (filter === 'refunded') return false;
    return true;
  }), [orders, filter]);
  const metrics = [
    { label: 'Active delivery zones', value: policy.isPending ? '—' : policy.isError ? 'Unavailable' : activeZoneCount?.toLocaleString('en-US') ?? '0', note: policy.isError ? 'Could not load delivery configuration' : policy.data?.active ? 'Configured zones' : zones.length ? 'Configured delivery zones are inactive' : 'No area zones configured; seller fees apply', icon: MapPin, tone: 'green', key: 'zones' },
    { label: 'Delivery fees collected', value: ordersQuery.isError ? '0' : ordersQuery.data ? money(collected) : '0', note: 'Delivery fees on recorded paid orders', icon: Banknote, tone: 'green', key: 'paid' },
    { label: 'Pending delivery fees', value: ordersQuery.isError ? '0' : ordersQuery.data ? money(pending) : '0', note: 'Delivery fees on uncancelled unpaid orders', icon: CalendarClock, tone: 'amber', key: 'pending' },
    { label: 'Refunded delivery fees', value: '0', note: 'Refunds are not tracked by this system', icon: RotateCcw, tone: 'red', key: 'refunded' }
  ];
  return <div className="delivery-fees-page">
    <header className="orders-topbar"><div className="orders-topbar-title"><span>Delivery Fees</span></div><div className="dashboard-topbar-actions"><AdminNotifications /></div></header>
    <header className="page-heading delivery-fees-heading"><div><h1>Delivery Fees Management</h1><p>Manage delivery zones and review order delivery charges.</p></div></header>
    <section className="delivery-fees-summary" aria-label="Delivery fee summary">
      {metrics.map(({ label, value, icon: Icon, tone, key }) => <button type="button" key={key} className={`delivery-fees-card tone-${tone} ${filter === key ? 'is-selected' : ''}`} aria-pressed={key === 'paid' || key === 'pending' || key === 'refunded' ? filter === key : undefined} onClick={() => {
        if (key === 'paid' || key === 'pending' || key === 'refunded') {
          setFilter(key);
          document.getElementById('delivery-transactions')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else document.getElementById('delivery-transactions')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }}><span className="delivery-fees-icon"><Icon size={22} /></span><span className="delivery-fees-copy"><span>{label}</span><strong><MetricValue value={value} loading={(key === 'zones' && policy.isPending) || ((key === 'paid' || key === 'pending') && ordersQuery.isPending)} /></strong></span></button>)}
    </section>
    <section id="delivery-transactions" className="panel delivery-transactions-panel"><div className="delivery-zone-header"><div><h2>Order Delivery Fees</h2><p>Recorded order delivery charges and payment status.</p></div><div className="delivery-filter-tabs" aria-label="Filter delivery fees">{(['all', 'paid', 'pending', 'refunded'] as const).map(value => <button type="button" key={value} className={filter === value ? 'active' : ''} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === 'all' ? 'All orders' : value === 'paid' ? 'Paid' : value === 'pending' ? 'Unpaid' : 'Refunded'}</button>)}</div></div>
      {ordersQuery.isPending ? <p className="loading-text" role="status">Loading delivery order records...</p> : ordersQuery.isError ? <div className="empty-state" role="alert"><p>Could not load delivery order records.</p><button className="secondary-button" onClick={() => void ordersQuery.refetch()}>Retry</button></div> : <div className="table-scroll"><table className="delivery-fees-table"><thead><tr><th>Order</th><th>Buyer</th><th>Delivery Area</th><th>Delivery Fee</th><th>Payment Status</th><th>Order Date</th></tr></thead><tbody>{filteredOrders.map(order => <tr key={order.id}><td>{order.id.slice(0, 8).toUpperCase()}</td><td>{order.address.name}</td><td>{order.address.area || 'Not provided'}</td><td>{money(Number(order.delivery_fee))}</td><td><span className={`delivery-zone-status ${order.payment_status === 'paid' ? 'active' : 'inactive'}`}><i />{order.payment_status}</span></td><td>{new Date(order.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!filteredOrders.length && <p className="delivery-fees-empty">{filter === 'refunded' ? 'Refunded fees are unavailable because refund records are not tracked by this system.' : 'No order delivery fees match this filter.'}</p>}</div>}
    </section>
  </div>;
}
