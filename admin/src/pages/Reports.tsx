import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Banknote, CalendarDays, Download, PackageCheck, RefreshCw, ShoppingCart, Truck } from 'lucide-react';
import { api } from '../api';
import { AdminNotifications } from '../components/AdminNotifications';
import { MetricValue } from '../components/MetricValue';
import { Modal } from '../components/Modal';
import { useAdminStore } from '../store/useAdminStore';
import { buildReport, getReportOrders, localDate } from '../data/reports';
import { OrderDetails, type OrderDetail } from '../components/OrderDetails';
import { TransactionReceipt } from '../components/TransactionReceipt';
import { WalletSummary, walletAvailableParts } from '../wallet';

type ReportApi = { payments_integrated: boolean; pending_commission: string | number; paid_revenue: string | number; paid_commission: string | number; paid_delivery_fees: string | number };
const money = (value: number) => `NLE ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const typeLabel = (type: string) => type === 'sale' ? 'Fixed price' : type === 'auction' ? 'Auction' : type === 'unknown' ? 'Not recorded' : type;

export function Reports() {
  const setSidebarOpen = useAdminStore(state => state.setSidebarOpen);
  const [selectedMetric, setSelectedMetric] = useState<number | null>(null);
  const [selectedOrder, setSelectedOrder] = useState('');
  const [receiptId, setReceiptId] = useState('');
  const [page, setPage] = useState(0);
  const fromDateRef = useRef<HTMLInputElement>(null);
  const toDateRef = useRef<HTMLInputElement>(null);
  const today = new Date();
  const [from, setFrom] = useState(localDate(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(localDate(today));
  const ordersQuery = useQuery({ queryKey: ['admin-report-orders'], queryFn: ({ signal }) => getReportOrders(signal), staleTime: 20000, refetchInterval: 30000, gcTime: 30 * 60 * 1000 });
  const detail = useQuery({ queryKey: ['admin-order-detail', selectedOrder], enabled: !!selectedOrder, queryFn: ({ signal }) => api<OrderDetail>(`/admin/orders/${selectedOrder}`, { signal }), refetchInterval: 15000 });
  const reportQuery = useQuery({ queryKey: ['admin-report-metadata'], queryFn: () => api<ReportApi>('/admin/reports'), staleTime: 20000, refetchInterval: 30000, gcTime: 30 * 60 * 1000 });
  const walletQuery = useQuery({ queryKey: ['admin-wallet'], queryFn: () => api<{ summary: WalletSummary }>('/admin/wallet'), staleTime: 10000, refetchInterval: 15000 });
  const invalidRange = !!from && !!to && from > to;
  const openDatePicker = (input: HTMLInputElement | null) => {
    if (!input) return;
    if (typeof input.showPicker === 'function') input.showPicker();
    else { input.focus(); input.click(); }
  };
  const result = useMemo(() => {
    try { return { report: buildReport(ordersQuery.data ?? [], from, to), error: '' }; }
    catch (error) { return { report: buildReport([], from, to), error: error instanceof Error ? error.message : 'Report amounts are unavailable.' }; }
  }, [ordersQuery.data, from, to]);
  const { paid, goodsSales, deliveryFees, commission, salesByDay, purchaseTypes } = result.report;
  const unavailable = (!ordersQuery.data && ordersQuery.isError) || !!result.error || invalidRange;
  const pageCount = Math.max(1, Math.ceil(paid.length / 50));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleOrders = paid.slice().reverse().slice(currentPage * 50, (currentPage + 1) * 50);
  const typeTotal = purchaseTypes.reduce((sum, item) => sum + item.value, 0);
  const typeGradient = typeTotal ? (() => { let cursor = 0; return `conic-gradient(${purchaseTypes.map((item, index) => { const start = cursor; cursor += item.value / typeTotal * 100; return `${['#20a56b', '#3b82d6', '#e8a11a', '#8056d8'][index % 4]} ${start}% ${cursor}%`; }).join(',')})`; })() : '#e1e9e5';
  const exportReport = () => {
    if (unavailable || ordersQuery.isPending) return;
    const rows = [['Order ID', 'Buyer', 'Order date', 'Goods sales (NLE)', 'Net delivery fee (NLE)', 'Commission recorded (NLE)', 'Payment status'], ...paid.map(order => [order.id, order.address.name, order.created_at, order.goods.toFixed(2), order.delivery.toFixed(2), order.commission.toFixed(2), order.payment_status])];
    const csv = rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `reports-${from || 'all'}-to-${to || 'all'}.csv`; link.click(); URL.revokeObjectURL(url);
  };
  const paidCommission = Number(reportQuery.data?.paid_commission);
  const paidRevenue = Number(reportQuery.data?.paid_revenue);
  const paidDeliveryFees = Number(reportQuery.data?.paid_delivery_fees);
  const walletParts = walletQuery.data ? walletAvailableParts(walletQuery.data.summary) : null;
  const metrics = [
    { label: 'Goods Sales', value: !Number.isFinite(paidRevenue) ? 'Unavailable' : money(paidRevenue), icon: ShoppingCart, tone: 'green', note: 'Same paid order goods total as Payment Records' },
    { label: 'Platform Commission', value: walletQuery.isError ? 'Unavailable' : walletParts ? money(walletParts.commission) : '—', icon: Banknote, tone: 'green', note: 'Same live value as the Platform Wallet' },
    { label: 'Delivery Fees Collected', value: walletQuery.isError ? 'Unavailable' : walletParts ? money(walletParts.delivery) : '—', icon: Truck, tone: 'amber', note: 'Same live value as the Platform Wallet' },
    { label: 'Paid Orders', value: unavailable ? 'Unavailable' : paid.length.toLocaleString('en-US'), icon: PackageCheck, tone: 'blue', note: 'Paid, non-cancelled orders in range' }
  ];
  const maxSales = Math.max(1, ...salesByDay.map(item => item.value));
  return <div className="reports-content reports-analytics-page">
    <header className="dashboard-topbar"><div className="dashboard-greeting"><button className="icon-button dashboard-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><span aria-hidden="true">☰</span></button><span className="greeting-copy"><strong>Reports</strong></span></div><div className="dashboard-topbar-actions"><AdminNotifications /></div></header>
    <header className="reports-analytics-heading"><div><h1>Reports &amp; Analytics</h1><p>Review marketplace performance and financial summaries.</p></div><div className="reports-date-tools"><label><button type="button" className="reports-calendar-button" aria-label="Choose start date" onClick={() => openDatePicker(fromDateRef.current)}><CalendarDays size={17} /></button><span className="sr-only">From date</span><input ref={fromDateRef} aria-label="From date" type="date" value={from} max={to || undefined} onChange={event => { setFrom(event.target.value); setPage(0); }} /></label><span aria-hidden="true">–</span><label><button type="button" className="reports-calendar-button" aria-label="Choose end date" onClick={() => openDatePicker(toDateRef.current)}><CalendarDays size={17} /></button><span className="sr-only">To date</span><input ref={toDateRef} aria-label="To date" type="date" value={to} min={from || undefined} onChange={event => { setTo(event.target.value); setPage(0); }} /></label><button className="secondary-button" disabled={ordersQuery.isFetching || reportQuery.isFetching} onClick={() => { void ordersQuery.refetch(); void reportQuery.refetch(); }}><RefreshCw size={16} />{ordersQuery.isFetching || reportQuery.isFetching ? 'Refreshing...' : 'Refresh'}</button><button className="secondary-button reports-export" disabled={ordersQuery.isPending || unavailable} onClick={exportReport}><Download size={16} />Export report</button></div></header>
    {result.error && <p className="field-error" role="alert">{result.error}</p>}
    {invalidRange && <p className="field-error" role="alert">Choose a valid date range.</p>}
    {ordersQuery.isError && <div className="dashboard-load-message" role="alert"><span>{ordersQuery.data ? 'Refresh failed. Showing the last loaded order records.' : 'Could not load saved order records for this report.'}</span><button className="secondary-button" onClick={() => void ordersQuery.refetch()}>Retry</button></div>}
    <section className="reports-analytics-metrics" aria-label="Report summary">{metrics.map(({ label, value, icon: Icon, tone, note }, index) => <button type="button" className="reports-analytics-card" key={label} aria-label={`View ${label.toLowerCase()} details`} aria-haspopup="dialog" disabled={ordersQuery.isPending || (index === 0 ? reportQuery.isPending || reportQuery.isError || !Number.isFinite(paidRevenue) : index < 3 ? walletQuery.isPending || walletQuery.isError : unavailable)} onClick={() => setSelectedMetric(index)}><span className={`reports-analytics-icon ${tone}`}><Icon size={23} /></span><span className="reports-analytics-copy"><span className="reports-analytics-label">{label}</span><strong className={value === 'Unavailable' ? 'unavailable' : ''}><MetricValue value={value} loading={index === 0 ? reportQuery.isPending : index < 3 ? walletQuery.isPending : ordersQuery.isPending} /></strong>{note && <small>{note}</small>}</span></button>)}</section>
    <div className="reports-analytics-grid">
      <section className="panel reports-sales-panel"><header><h2>Goods Sales Trend</h2><p>Paid goods grouped by order date. Cancelled orders excluded.</p></header>{ordersQuery.isPending ? <p className="loading-text" role="status">Loading paid order records...</p> : unavailable ? <p role="alert">Sales trend is unavailable.</p> : !paid.length ? <div className="reports-empty-chart"><div className="reports-zero-chart" aria-hidden="true"><span>{from || 'All dates'}</span><i /></div><p>No paid orders in this period.</p></div> : <div className="reports-sales-chart" role="img" aria-label={`Goods sales trend from ${from} to ${to}`}><div className="reports-chart-y"><span>{money(maxSales)}</span><span>{money(maxSales * .66)}</span><span>{money(maxSales * .33)}</span><span>NLE 0.00</span></div><div className="reports-chart-plot"><div className="reports-grid-lines"><i /><i /><i /><i /></div><svg viewBox="0 0 700 220" preserveAspectRatio="none"><defs><linearGradient id="reports-sales-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#24aa70" stopOpacity=".27"/><stop offset="100%" stopColor="#24aa70" stopOpacity=".02"/></linearGradient></defs><path d={`${salesByDay.map((point,index)=>`${index===0?'M':'L'} ${index*700/Math.max(1,salesByDay.length-1)} ${210-point.value/maxSales*190}`).join(' ')} L 700 220 L 0 220 Z`} fill="url(#reports-sales-fill)"/><polyline points={salesByDay.map((point,index)=>`${index*700/Math.max(1,salesByDay.length-1)},${210-point.value/maxSales*190}`).join(' ')} fill="none" stroke="#1da66b" strokeWidth="3" vectorEffect="non-scaling-stroke"/>{salesByDay.map((point,index)=><circle key={point.day} cx={index*700/Math.max(1,salesByDay.length-1)} cy={210-point.value/maxSales*190} r="4" fill="#1da66b"><title>{`${point.day}: ${money(point.value)}`}</title></circle>)}</svg><div className="reports-chart-x"><span>{salesByDay[0]?.day}</span><span>{salesByDay.at(-1)?.day}</span></div></div></div>}</section>
      <section className="panel reports-type-panel"><header><h2>Sales by Purchase Type</h2><p>Breakdown of paid goods by recorded listing type.</p></header>{ordersQuery.isPending ? <p role="status">Loading purchase types...</p> : unavailable ? <p role="alert">Purchase type data is unavailable.</p> : <div className="reports-type-content"><div className="reports-type-donut" style={{ background: typeGradient }}><div><span>Total</span><strong>{money(typeTotal)}</strong></div></div>{purchaseTypes.length ? <ul>{purchaseTypes.map((item,index)=><li key={item.type}><i style={{ backgroundColor:['#20a56b','#3b82d6','#e8a11a','#8056d8'][index%4] }} />{typeLabel(item.type)}<strong>{money(item.value)}</strong></li>)}</ul> : <p>No paid orders in this period.</p>}</div>}</section>
    </div>
    <section className="panel reports-delivered-panel"><header><div><h2>Paid Orders</h2><p>{unavailable || ordersQuery.isPending ? 'Records unavailable while loading or resolving errors' : `${paid.length.toLocaleString('en-US')} paid, non-cancelled records in the selected date range`}</p></div></header>{ordersQuery.isPending ? <p className="loading-text" role="status">Loading paid orders...</p> : unavailable ? <p role="alert">Paid order records are unavailable.</p> : <div className="table-scroll"><table className="reports-delivered-table"><thead><tr><th>Order ID</th><th>Buyer</th><th>Goods (NLE)</th><th>Net delivery (NLE)</th><th>Commission (NLE)</th><th>Payment status</th><th>Order status</th><th>Date</th></tr></thead><tbody>{visibleOrders.map(order=><tr key={order.id}><td><button className="secondary-button" aria-label={`View order ${order.id}`} onClick={() => setSelectedOrder(order.id)}>{order.id.slice(0,8).toUpperCase()}</button></td><td>{order.address.name}</td><td>{money(order.goods)}</td><td>{money(order.delivery)}</td><td>{money(order.commission)}</td><td><span className={`reports-payment-status ${order.payment_status==='paid'?'paid':'unpaid'}`}>{order.payment_status}</span></td><td>{order.status.replaceAll('_', ' ')}</td><td>{new Date(order.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!paid.length && <p className="reports-table-empty">No paid orders in this period.</p>}</div>}</section>
    {!unavailable && paid.length > 50 && <nav aria-label="Paid orders pages" className="reports-date-tools"><button className="secondary-button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>Page {currentPage + 1} of {pageCount}</span><button className="secondary-button" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button></nav>}
    {selectedMetric !== null && <Modal title={`${metrics[selectedMetric].label} details`} onClose={() => setSelectedMetric(null)} className="reports-details-dialog">
      <p className="muted-note">{selectedMetric < 3 ? 'Paid orders in the selected date range, excluding cancelled orders' : `${from || 'All dates'} to ${to || 'All dates'} | Paid orders, filtered by order date`}</p>
      {(selectedMetric < 3 ? reportQuery.isError || !reportQuery.data : unavailable) ? <p role="alert">Could not load report details. Close this dialog and retry.</p> : <>
        <p className="reports-details-total">{metrics[selectedMetric].label}: <strong>{metrics[selectedMetric].value}</strong></p>
        {selectedMetric < 3 ? <p className="reports-table-empty">This total matches the paid order records shown in Payment Records.</p> : paid.length ? <div className="table-scroll"><table><thead><tr><th>Order ID</th><th>Buyer</th><th>Date</th><th>Status</th></tr></thead><tbody>
          {paid.slice().reverse().map(order => <tr key={order.id}><td>{order.id}</td><td>{order.address.name}</td><td>{new Date(order.created_at).toLocaleDateString()}</td><td>{order.status.replaceAll('_', ' ')}</td></tr>)}
        </tbody></table></div> : <p className="reports-table-empty">No paid orders in this period.</p>}
        <button type="button" className="secondary-button" onClick={exportReport}>Export report</button>
      </>}
    </Modal>}
    {selectedOrder && <Modal title="Order details" onClose={() => setSelectedOrder('')} className="order-details-dialog">{detail.isError ? <p role="alert">Could not load this order. <button className="secondary-button" onClick={() => void detail.refetch()}>Retry</button></p> : detail.data ? <OrderDetails order={detail.data} onReceipt={() => setReceiptId(selectedOrder)} /> : <p role="status">Loading order details...</p>}</Modal>}
    {receiptId && <TransactionReceipt orderId={receiptId} onClose={() => setReceiptId('')} />}
    {!reportQuery.isPending && !reportQuery.isError && reportQuery.data?.payments_integrated && <p className="reports-payment-note">Monime collections and seller wallet payouts are reconciled from provider status and webhook events.</p>}
  </div>;
}
