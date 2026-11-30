import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Banknote, CalendarDays, Download, PackageCheck, ShoppingCart, Truck } from 'lucide-react';
import { api } from '../api';
import { AdminNotifications } from '../components/AdminNotifications';
import { MetricValue } from '../components/MetricValue';
import { Modal } from '../components/Modal';
import { useAdminStore } from '../store/useAdminStore';

type ReportItem = { product?: { listing_type?: string }; subtotal: string | number };
type ReportSeller = { commission?: string | number; items?: ReportItem[] };
type ReportOrder = { id: string; status: string; payment_status: string; created_at: string; subtotal: string | number; delivery_fee: string | number; address: { name: string; area?: string }; sellers: ReportSeller[] };
type ReportOrderPage = { items: ReportOrder[]; total: number };
type ReportApi = { payments_integrated: boolean; pending_commission: string | number };

async function getReportOrders(): Promise<ReportOrder[]> {
  const first = await api<ReportOrderPage>('/admin/orders?limit=100&offset=0');
  const rows = [...first.items];
  for (let offset = first.items.length; offset < first.total; offset += 100) {
    const page = await api<ReportOrderPage>(`/admin/orders?limit=100&offset=${offset}`);
    if (!page.items.length) throw new Error('Order data is incomplete. Refresh reports to retry.');
    rows.push(...page.items);
  }
  return rows;
}

const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const money = (value: number) => `NLE ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const typeLabel = (type: string) => type === 'sale' ? 'Fixed price' : type === 'auction' ? 'Auction' : type;

export function Reports() {
  const setSidebarOpen = useAdminStore(state => state.setSidebarOpen);
  const [selectedMetric, setSelectedMetric] = useState<number | null>(null);
  const today = new Date();
  const [from, setFrom] = useState(localDate(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(localDate(today));
  const ordersQuery = useQuery({ queryKey: ['admin-report-orders'], queryFn: getReportOrders, staleTime: 20000, refetchInterval: 30000, gcTime: 30 * 60 * 1000 });
  const reportQuery = useQuery({ queryKey: ['admin-report-metadata'], queryFn: () => api<ReportApi>('/admin/reports'), staleTime: 20000, refetchInterval: 30000, gcTime: 30 * 60 * 1000 });
  const orders = ordersQuery.data ?? [];
  const invalidRange = !!from && !!to && from > to;
  const delivered = useMemo(() => orders.filter(order => order.status === 'delivered' && (!from || localDate(new Date(order.created_at)) >= from) && (!to || localDate(new Date(order.created_at)) <= to)).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)), [orders, from, to]);
  const goodsSales = delivered.reduce((sum, order) => sum + Number(order.subtotal), 0);
  const deliveryFees = delivered.reduce((sum, order) => sum + Number(order.delivery_fee), 0);
  const commission = delivered.reduce((sum, order) => sum + order.sellers.reduce((sellerSum, seller) => sellerSum + Number(seller.commission ?? 0), 0), 0);
  const salesByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const order of delivered) map.set(localDate(new Date(order.created_at)), (map.get(localDate(new Date(order.created_at))) || 0) + Number(order.subtotal));
    return Array.from(map, ([day, value]) => ({ day, value }));
  }, [delivered]);
  const purchaseTypes = useMemo(() => {
    const map = new Map<string, number>();
    for (const order of delivered) for (const seller of order.sellers) for (const item of seller.items ?? []) {
      const type = item.product?.listing_type;
      if (type) map.set(type, (map.get(type) || 0) + Number(item.subtotal));
    }
    return Array.from(map, ([type, value]) => ({ type, value }));
  }, [delivered]);
  const typeTotal = purchaseTypes.reduce((sum, item) => sum + item.value, 0);
  const typeGradient = typeTotal ? (() => { let cursor = 0; return `conic-gradient(${purchaseTypes.map((item, index) => { const start = cursor; cursor += item.value / typeTotal * 100; return `${['#20a56b', '#3b82d6', '#e8a11a', '#8056d8'][index % 4]} ${start}% ${cursor}%`; }).join(',')})`; })() : '#e1e9e5';
  const exportReport = () => {
    const rows = [['Order ID', 'Buyer', 'Order date', 'Goods sales (NLE)', 'Delivery fee (NLE)', 'Commission recorded (NLE)', 'Payment status'], ...delivered.map(order => [order.id, order.address.name, order.created_at, order.subtotal, order.delivery_fee, order.sellers.reduce((sum, seller) => sum + Number(seller.commission ?? 0), 0), order.payment_status])];
    const csv = rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `reports-${from || 'all'}-to-${to || 'all'}.csv`; link.click(); URL.revokeObjectURL(url);
  };
  const metrics = [
    { label: 'Goods Sales', value: ordersQuery.isError ? 'Unavailable' : money(goodsSales), icon: ShoppingCart, tone: 'green', note: 'Delivered order goods value' },
    { label: 'Platform Commission', value: ordersQuery.isError ? 'Unavailable' : money(commission), icon: Banknote, tone: 'green', note: 'Recorded commission on delivered orders' },
    { label: 'Delivery Fees', value: ordersQuery.isError ? 'Unavailable' : money(deliveryFees), icon: Truck, tone: 'amber', note: 'Delivery fees on delivered orders' },
    { label: 'Delivered Orders', value: ordersQuery.isError ? 'Unavailable' : delivered.length.toLocaleString('en-US'), icon: PackageCheck, tone: 'blue', note: '' }
  ];
  const maxSales = Math.max(1, ...salesByDay.map(item => item.value));
  return <div className="reports-content reports-analytics-page">
    <header className="dashboard-topbar"><div className="dashboard-greeting"><button className="icon-button dashboard-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><span aria-hidden="true">☰</span></button><span className="greeting-copy"><strong>Reports</strong></span></div><div className="dashboard-topbar-actions"><AdminNotifications /></div></header>
    <header className="reports-analytics-heading"><div><h1>Reports &amp; Analytics</h1><p>Review marketplace performance and financial summaries.</p></div><div className="reports-date-tools"><label><CalendarDays size={17} /><span className="sr-only">From date</span><input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></label><span aria-hidden="true">–</span><label><span className="sr-only">To date</span><input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></label><button className="secondary-button reports-export" disabled={ordersQuery.isPending || ordersQuery.isError || invalidRange} onClick={exportReport}><Download size={16} />Export report</button></div></header>
    {invalidRange && <p className="field-error" role="alert">Choose a valid date range.</p>}
    {ordersQuery.isError && <div className="dashboard-load-message" role="alert"><span>Could not load saved order records for this report.</span><button className="secondary-button" onClick={() => void ordersQuery.refetch()}>Retry</button></div>}
    <section className="reports-analytics-metrics" aria-label="Report summary">{metrics.map(({ label, value, icon: Icon, tone, note }, index) => <button type="button" className="reports-analytics-card" key={label} aria-label={`View ${label.toLowerCase()} details`} aria-haspopup="dialog" disabled={ordersQuery.isPending || ordersQuery.isError || invalidRange} onClick={() => setSelectedMetric(index)}><span className={`reports-analytics-icon ${tone}`}><Icon size={23} /></span><span className="reports-analytics-copy"><span className="reports-analytics-label">{label}</span><strong className={value === 'Unavailable' ? 'unavailable' : ''}><MetricValue value={value} loading={ordersQuery.isPending} /></strong>{note && <small>{note}</small>}</span></button>)}</section>
    <div className="reports-analytics-grid">
      <section className="panel reports-sales-panel"><header><h2>Goods Sales Trend</h2><p>Daily delivered-order goods value; payment is not confirmed by this report.</p></header>{ordersQuery.isPending ? <p className="loading-text" role="status">Loading delivered order records...</p> : !delivered.length ? <div className="reports-empty-chart"><div className="reports-zero-chart" aria-hidden="true"><span>{from || 'All dates'}</span><i /></div><p>No delivered orders in this period.</p></div> : <div className="reports-sales-chart" role="img" aria-label={`Goods sales trend from ${from} to ${to}`}><div className="reports-chart-y"><span>{money(maxSales)}</span><span>{money(maxSales * .66)}</span><span>{money(maxSales * .33)}</span><span>NLE 0.00</span></div><div className="reports-chart-plot"><div className="reports-grid-lines"><i /><i /><i /><i /></div><svg viewBox="0 0 700 220" preserveAspectRatio="none"><defs><linearGradient id="reports-sales-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#24aa70" stopOpacity=".27"/><stop offset="100%" stopColor="#24aa70" stopOpacity=".02"/></linearGradient></defs><path d={`${salesByDay.map((point,index)=>`${index===0?'M':'L'} ${index*700/Math.max(1,salesByDay.length-1)} ${210-point.value/maxSales*190}`).join(' ')} L 700 220 L 0 220 Z`} fill="url(#reports-sales-fill)"/><polyline points={salesByDay.map((point,index)=>`${index*700/Math.max(1,salesByDay.length-1)},${210-point.value/maxSales*190}`).join(' ')} fill="none" stroke="#1da66b" strokeWidth="3" vectorEffect="non-scaling-stroke"/>{salesByDay.map((point,index)=><circle key={point.day} cx={index*700/Math.max(1,salesByDay.length-1)} cy={210-point.value/maxSales*190} r="4" fill="#1da66b"><title>{`${point.day}: ${money(point.value)}`}</title></circle>)}</svg><div className="reports-chart-x"><span>{salesByDay[0]?.day}</span><span>{salesByDay.at(-1)?.day}</span></div></div></div>}</section>
      <section className="panel reports-type-panel"><header><h2>Sales by Purchase Type</h2><p>Breakdown of delivered goods by recorded listing type.</p></header><div className="reports-type-content"><div className="reports-type-donut" style={{ background: typeGradient }}><div><span>Total</span><strong>{money(typeTotal)}</strong></div></div>{purchaseTypes.length ? <ul>{purchaseTypes.map((item,index)=><li key={item.type}><i style={{ backgroundColor:['#20a56b','#3b82d6','#e8a11a','#8056d8'][index%4] }} />{typeLabel(item.type)}<strong>{money(item.value)}</strong></li>)}</ul> : <p>Purchase type is not recorded in delivered order snapshots.</p>}</div></section>
    </div>
    <section className="panel reports-delivered-panel"><header><div><h2>Delivered Orders</h2><p>{delivered.length.toLocaleString('en-US')} records in the selected date range</p></div></header>{ordersQuery.isPending ? <p className="loading-text" role="status">Loading delivered orders...</p> : <div className="table-scroll"><table className="reports-delivered-table"><thead><tr><th>Order ID</th><th>Buyer</th><th>Goods (NLE)</th><th>Delivery (NLE)</th><th>Commission (NLE)</th><th>Payment status</th><th>Date</th></tr></thead><tbody>{delivered.slice().reverse().slice(0,50).map(order=><tr key={order.id}><td>{order.id.slice(0,8).toUpperCase()}</td><td>{order.address.name}</td><td>{money(Number(order.subtotal))}</td><td>{money(Number(order.delivery_fee))}</td><td>{money(order.sellers.reduce((sum,seller)=>sum+Number(seller.commission??0),0))}</td><td><span className={`reports-payment-status ${order.payment_status==='paid'?'paid':'unpaid'}`}>{order.payment_status}</span></td><td>{new Date(order.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!delivered.length && <p className="reports-table-empty">No delivered orders in this period.</p>}</div>}</section>
    {selectedMetric !== null && <Modal title={`${metrics[selectedMetric].label} details`} onClose={() => setSelectedMetric(null)} className="reports-details-dialog">
      <p className="muted-note">{from || 'All dates'} to {to || 'All dates'} ? Delivered orders</p>
      {ordersQuery.isError ? <p role="alert">Could not load report details. Close this dialog and retry.</p> : <>
        <p className="reports-details-total">{metrics[selectedMetric].label}: <strong>{metrics[selectedMetric].value}</strong></p>
        {delivered.length ? <div className="table-scroll"><table><thead><tr><th>Order ID</th><th>Buyer</th><th>Date</th><th>{selectedMetric === 3 ? 'Status' : `${metrics[selectedMetric].label} (NLE)`}</th></tr></thead><tbody>
          {delivered.slice().reverse().map(order => <tr key={order.id}><td>{order.id}</td><td>{order.address.name}</td><td>{new Date(order.created_at).toLocaleDateString()}</td><td>{selectedMetric === 3 ? 'Delivered' : money(selectedMetric === 0 ? Number(order.subtotal) : selectedMetric === 1 ? order.sellers.reduce((sum, seller) => sum + Number(seller.commission ?? 0), 0) : Number(order.delivery_fee))}</td></tr>)}
        </tbody></table></div> : <p className="reports-table-empty">No delivered orders in this period.</p>}
        <button type="button" className="secondary-button" onClick={exportReport}>Export report</button>
      </>}
    </Modal>}
    {!reportQuery.isPending && !reportQuery.isError && !reportQuery.data?.payments_integrated && <p className="reports-payment-note">Payments are simulated for demonstration. Paid order records do not confirm money collection or seller transfers.</p>}
  </div>;
}
