import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, ChevronDown, Clock3, PackageCheck, RefreshCw, Search, ShoppingCart, Truck, XCircle } from 'lucide-react';
import { api } from '../api';
import { Modal } from '../components/Modal';
import { AdminNotifications } from '../components/AdminNotifications';

type Order = {
  id: string;
  status: string;
  payment_status: string;
  address: { name: string };
  total: string;
  delivery_fee: string;
  sellers: { seller_id: string; seller_name: string; status: string; subtotal: string; items?: unknown[] }[];
};
type OrderPage = { items: Order[]; total: number; limit: number; offset: number };
const PAGE_SIZE = 24;
const statusLabel: Record<string, string> = { pending_payment: 'Pending', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
const money = (value: string | number | undefined) => `NLE ${Number(value ?? 0).toLocaleString('en-US')}`;

async function getAllOrders(): Promise<Order[]> {
  const first = await api<OrderPage>(`/admin/orders?limit=100&offset=0`);
  const orders = [...first.items];
  for (let offset = first.items.length; offset < first.total; offset += 100) {
    const page = await api<OrderPage>(`/admin/orders?limit=100&offset=${offset}`);
    orders.push(...page.items);
    if (!page.items.length) throw new Error('Order data is incomplete. Please refresh to retry.');
  }
  return orders;
}

export function Orders({ commissions = false }: { commissions?: boolean }) {
  const [offset, setOffset] = useState(0), [selected, setSelected] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [search, setSearch] = useState(''), [status, setStatus] = useState('All order statuses'), [payment, setPayment] = useState('All payment statuses');
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ['admin-orders', offset], queryFn: () => api<OrderPage>(`/admin/orders?limit=${PAGE_SIZE}&offset=${offset}`), refetchInterval: 15000 });
  // Counts are derived from every record returned by the existing admin orders API.
  const totals = useQuery({ queryKey: ['admin-orders-all-counts'], queryFn: getAllOrders, refetchInterval: 30000 });
  const detail = useQuery({ queryKey: ['admin-order-detail', selected], enabled: !!selected, queryFn: () => api(`/admin/orders/${selected}`), refetchInterval: 15000 });
  const list = commissions ? totals : query;
  const filteredOrders = useMemo(() => (commissions ? totals.data ?? [] : query.data?.items ?? []).filter(order => {
    const term = search.trim().toLowerCase();
    const matchesText = !term || order.id.toLowerCase().includes(term) || order.address.name.toLowerCase().includes(term) || order.sellers.some(seller => seller.seller_name.toLowerCase().includes(term));
    return matchesText && (status === 'All order statuses' || (status === 'Pending' ? order.status === 'pending_payment' : statusLabel[order.status] === status)) && (payment === 'All payment statuses' || order.payment_status.toLowerCase() === payment.toLowerCase());
  }), [commissions, totals.data, query.data?.items, search, status, payment]);
  const currentOffset = commissions ? Math.min(offset, Math.max(0, Math.ceil(filteredOrders.length / PAGE_SIZE) - 1) * PAGE_SIZE) : offset;
  const visibleOrders = commissions ? filteredOrders.slice(currentOffset, currentOffset + PAGE_SIZE) : filteredOrders;
  const listTotal = commissions ? filteredOrders.length : query.data?.total ?? 0;
  function filterStatus(value: string) { setStatus(value); setOffset(0); }
  function selectSummary(value: string) { filterStatus(value); setPayment('All payment statuses'); setSearch(''); document.querySelector('.orders-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  async function cancel() {
    setBusy(true); setError(''); setSuccess('');
    try {
      await api(`/admin/orders/${selected}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) });
      setSuccess('Order cancelled. Reserved stock restored once.');
      await cache.invalidateQueries({ queryKey: ['admin-orders'] });
      await cache.invalidateQueries({ queryKey: ['admin-order-detail'] });
      await cache.invalidateQueries({ queryKey: ['admin-orders-all-counts'] });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not cancel order.'); }
    finally { setBusy(false); }
  }
  async function deleteOrder() {
    setBusy(true); setError(''); setSuccess('');
    try {
      await api(`/admin/orders/${selected}`, { method: 'DELETE' });
      setSelected(''); setConfirmDelete(false);
      await cache.invalidateQueries({ queryKey: ['admin-orders'] });
      await cache.invalidateQueries({ queryKey: ['admin-order-detail'] });
      await cache.invalidateQueries({ queryKey: ['admin-orders-all-counts'] });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not delete order.'); }
    finally { setBusy(false); }
  }
  const summary = [
    { filter: 'All order statuses', label: 'Total Orders', count: totals.data?.length, icon: ShoppingCart, tone: 'green' },
    { filter: 'Pending', label: 'Pending Orders', count: totals.data?.filter(o => o.status === 'pending_payment').length, icon: Clock3, tone: 'amber' },
    { filter: 'Shipped', label: 'Shipped Orders', count: totals.data?.filter(o => o.status === 'shipped').length, icon: Truck, tone: 'blue' },
    { filter: 'Delivered', label: 'Delivered Orders', count: totals.data?.filter(o => o.status === 'delivered').length, icon: Box, tone: 'purple' },
    { filter: 'Cancelled', label: 'Cancelled Orders', count: totals.data?.filter(o => o.status === 'cancelled').length, icon: XCircle, tone: 'red' },
  ];
  return <div className="orders-page">
    <header className="orders-topbar"><div className="orders-topbar-title"><span>{commissions ? 'Commissions' : 'Orders'}</span></div><div className="dashboard-topbar-actions"><button className="secondary-button" disabled={query.isFetching || totals.isFetching} onClick={() => { void query.refetch(); void totals.refetch(); }}><RefreshCw size={16} />Refresh</button><AdminNotifications /></div></header>
    <header className="orders-heading"><h1>{commissions ? 'Commissions Management' : 'Orders Management'}</h1><p>{commissions ? 'Review order commissions calculated from stored seller breakdowns.' : 'Monitor purchases, payments and delivery progress.'}</p></header>
    <section className="orders-summary" aria-label="Order totals">
      {summary.map(({ filter, label, count, icon: Icon, tone }) => <button type="button" aria-pressed={status === filter} onClick={() => selectSummary(filter)} className={`orders-summary-card tone-${tone}`} key={label}><span className="orders-summary-icon"><Icon size={25} /></span><div><h2>{label}</h2><strong>{totals.isPending ? '—' : totals.isError ? 'Unavailable' : count?.toLocaleString('en-US') ?? '0'}</strong></div></button>)}
      {totals.isError && <button className="text-button orders-retry" onClick={() => void totals.refetch()}>Retry loading exact totals</button>}
    </section>
    <section className="orders-list" aria-label="All orders">
      <div className="orders-toolbar"><h2>{commissions ? 'All Commissions' : 'All Orders'}</h2><label className="orders-search"><Search size={20} /><input aria-label="Search orders" placeholder="Search order ID or buyer" value={search} onChange={e => { setSearch(e.target.value); setOffset(0); }} /></label><label className="orders-filter"><span className="sr-only">Filter by order status</span><select value={status} onChange={e => filterStatus(e.target.value)}><option>All order statuses</option>{['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].map(v => <option key={v}>{v}</option>)}</select><ChevronDown size={16} /></label><label className="orders-filter"><span className="sr-only">Filter by payment status</span><select value={payment} onChange={e => { setPayment(e.target.value); setOffset(0); }}><option>All payment statuses</option><option>Unpaid</option><option>Paid</option></select><ChevronDown size={16} /></label></div>
      {list.isPending ? <p className="loading-text">Loading orders...</p> : list.isError ? <div className="empty-state"><p>{list.error?.message}</p><button className="secondary-button" onClick={() => void list.refetch()}>Retry</button></div> : <><div className="table-scroll orders-table-scroll"><table className="orders-table"><thead><tr><th>Order ID / Buyer</th><th>Seller</th><th>Type</th><th>Goods</th><th>Delivery</th><th>Total</th><th>Payment</th><th>Order Status</th><th>Actions</th></tr></thead><tbody>{visibleOrders.map(order => {
        const seller = order.sellers[0];
        const itemCount = order.sellers.reduce((sum, item) => sum + (item.items?.length ?? 0), 0);
        return <tr key={order.id}><td><span className="order-id">#{order.id.slice(0, 8).toUpperCase()}</span><span className="order-buyer">{order.address.name}</span></td><td>{order.sellers.map(s => <span className="order-seller" key={s.seller_id}>{s.seller_name}</span>)}</td><td><span className="order-type"><ShoppingCart size={17} />Buy now</span></td><td>{itemCount ? `${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : seller ? money(seller.subtotal) : '—'}</td><td>{money(order.delivery_fee)}</td><td>{money(order.total)}</td><td><span className={`order-payment ${order.payment_status === 'paid' ? 'paid' : 'unpaid'}`}><i />{order.payment_status}</span></td><td><span className={`order-status status-${order.status}`}><PackageCheck size={17} />{statusLabel[order.status] ?? order.status}</span></td><td><button className="order-view" onClick={() => { setSelected(order.id); setError(''); setSuccess(''); }}>View</button></td></tr>;
      })}</tbody></table></div>{!visibleOrders.length && <div className="empty-state"><Box size={28} /><h2>No matching orders</h2><p>Try another search or status.</p><button className="text-button" onClick={() => { setSearch(''); setStatus('All order statuses'); setPayment('All payment statuses'); setOffset(0); }}>Clear filters</button></div>}<div className="orders-footer"><span>{listTotal.toLocaleString('en-US')} orders · Showing {visibleOrders.length} on this page</span><button className="secondary-button" disabled={!currentOffset || list.isFetching} onClick={() => setOffset(Math.max(0, currentOffset - PAGE_SIZE))}>Previous</button><button className="secondary-button" disabled={currentOffset + PAGE_SIZE >= listTotal || list.isFetching} onClick={() => setOffset(currentOffset + PAGE_SIZE)}>Next</button></div></>}
    </section>
    {selected && <Modal title={commissions ? "Commission Details" : "Order Details"} onClose={() => { if (!busy) { setSelected(''); setConfirmDelete(false); } }}>{detail.isPending ? <p>Loading details...</p> : detail.isError ? <button className="secondary-button" onClick={() => void detail.refetch()}>Retry order details</button> : <><p className="muted-note">#{detail.data.id} | {detail.data.status} | Payment: {detail.data.payment_status}</p><p>{detail.data.address.name} | {detail.data.address.phone}</p><p>{detail.data.address.address}, {detail.data.address.area}</p><dl className="details-list">{[['Subtotal', detail.data.subtotal], ['Delivery fee', detail.data.delivery_fee], ['Delivery discount', detail.data.delivery_discount], ['Original total', detail.data.total], ['Current unpaid amount', detail.data.active_total]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{money(v)}</dd></div>)}</dl>{detail.data.sellers.map((s: any) => <section key={s.seller_id} className="order-seller-detail"><h3>{s.seller_name}</h3><p className="muted-note">Seller ID: {s.seller_id} | {s.status}</p>{s.items.map((i: any) => <div key={i.product_id}><p>{i.product.name} x {i.quantity} at {money(i.unit_price)}</p><p className="muted-note">{i.product.description} | {i.product.condition} | {i.product.location}</p></div>)}<p>Product subtotal: {money(s.subtotal)}</p><p>Delivery: {money(s.delivery_fee)} | Discount: {money(s.delivery_discount)}</p><p>Commission (5%): {money(s.commission)}</p><p>Seller share after commission: {money(s.pending_earnings)}</p></section>)}<p className="muted-note">{detail.data.payment_status === 'paid' ? 'Payment is recorded as paid.' : 'Payment has not been recorded.'}</p>{detail.data.status === 'pending_payment' && <button className="secondary-button" disabled={busy} onClick={() => void cancel()}>Cancel Unpaid Order</button>}{detail.data.payment_status === 'unpaid' && !commissions && (confirmDelete ? <div className="modal-actions" role="group" aria-label="Confirm order deletion"><p>This permanently deletes the unpaid order and restores reserved stock. Orders with payment, dispute, auction or support records cannot be deleted.</p><button className="secondary-button" disabled={busy} onClick={() => setConfirmDelete(false)}>Keep Order</button><button className="secondary-button" disabled={busy} onClick={() => void deleteOrder()}>{busy ? 'Deleting…' : 'Confirm Delete'}</button></div> : <button className="secondary-button" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete Unpaid Order</button>)}</>}{error && <p role="alert">{error}</p>}{success && <p role="status">{success}</p>}</Modal>}
  </div>;
}
