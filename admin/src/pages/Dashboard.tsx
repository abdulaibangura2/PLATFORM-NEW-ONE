import { ConfirmOrderButton } from '../components/ConfirmOrderButton';
import { OrderDetails, type OrderDetail } from '../components/OrderDetails';
import { TransactionReceipt } from '../components/TransactionReceipt';
import { MetricValue } from '../components/MetricValue';
import { AdminAvatar, ProfileAvatar } from '../components/ProfileAvatar';
import { AdminNotifications } from '../components/AdminNotifications';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, LogOut, RefreshCw, ChevronRight, Users, Package, UserCheck, Clock, Activity, ShieldCheck, Gavel, ClipboardList, Percent, ShieldAlert, Truck, type LucideIcon } from 'lucide-react';
import { api, useAdminSession } from '../api';
import { getOverviewSummary, getOverview, type Activity as ActivityItem, type Overview, type Section } from '../data/mock';
import { useAdminStore } from '../store/useAdminStore';
import { GrowthChart } from '../components/GrowthChart';
import { Modal } from '../components/Modal';
import { DisputeControls } from '../components/PlatformControls';

const metricDestinations = ['Users', 'Products', 'Sellers', 'Sellers'] as const;
const metricIcons = [Users, Package, Clock, UserCheck];
const reportIcons = [Users, Package, Clock, ShieldCheck];
type DashboardOrder = {
  id: string; status: string; payment_status: string; created_at: string; subtotal: string; delivery_fee: string; total: string;
  address: { name: string }; sellers: { seller_name: string; pending_commission?: string; pending_earnings?: string; items?: unknown[] }[];
};
type OrderPage = { items: DashboardOrder[]; total: number };
type DashboardDispute = { id: string; status: string };
export type SellerApplication = { id: string; name: string; business_name: string; submitted_at: string; status: string };
export type AdminReport = { active_auctions: string | number; pending_commission: string | number; paid_revenue: string | number; payments_integrated: boolean; paid_orders?: string | number; shipped_orders?: string | number; open_disputes?: string | number };
type DashboardAuction = {
  id: string;
  name: string;
  image: string;
  seller_id: string;
  starting_price: string;
  current_bid: string;
  bid_count: number;
  starts_at: string;
  ends_at: string;
  status: string;
  server_time: string;
  is_scheduled: boolean;
  can_bid: boolean;
};

export async function getDashboardAuctions(signal: AbortSignal): Promise<DashboardAuction[]> {
  const rows = new Map<string, DashboardAuction>();
  for (let offset = 0; ; offset += 100) {
    const page = await api<{ items: DashboardAuction[] }>(`/admin/auctions?limit=100&offset=${offset}`, { signal });
    page.items.forEach(auction => rows.set(auction.id, auction));
    if (page.items.length < 100) return [...rows.values()];
  }
}

export async function getDashboardOrders(): Promise<DashboardOrder[]> {
  const first = await api<OrderPage>('/admin/orders?limit=100&offset=0');
  const orders = [...first.items];
  for (let offset = first.items.length; offset < first.total; offset += 100) {
    const page = await api<OrderPage>(`/admin/orders?limit=100&offset=${offset}`);
    if (!page.items.length) throw new Error('Order data is incomplete. Refresh the dashboard to retry.');
    orders.push(...page.items);
  }
  return orders;
}
export async function getDashboardDisputes(): Promise<DashboardDispute[]> {
  const rows: DashboardDispute[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await api<DashboardDispute[]>(`/admin/disputes?limit=100&offset=${offset}`);
    rows.push(...page);
    if (page.length < 100) return rows;
  }
}
const money = (value: string | number) => `NLE ${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const orderStatuses = [
  { key: 'pending_payment', label: 'Awaiting payment', color: '#e8a11a' },
  { key: 'pending_confirmation', label: 'Pending confirmation', color: '#d78316' },
  { key: 'confirmed', label: 'Confirmed', color: '#16824e' },
  { key: 'processing', label: 'Processing', color: '#20a36a' },
  { key: 'shipped', label: 'Shipped', color: '#3983df' },
  { key: 'delivered', label: 'Delivered', color: '#8056d8' },
  { key: 'cancelled', label: 'Cancelled', color: '#dc4654' }
];

function OrderStatusPanel({ orders, loading, unavailable }: { orders: DashboardOrder[]; loading: boolean; unavailable: boolean }) {
  const counts = orderStatuses.map(item => ({ ...item, count: orders.filter(order => order.status === item.key).length }));
  const total = counts.reduce((sum, item) => sum + item.count, 0);
  let cursor = 0;
  const gradient = total ? `conic-gradient(${counts.map(item => { const start = cursor; cursor += item.count / total * 100; return `${item.color} ${start}% ${cursor}%`; }).join(',')})` : '#e8edf2';
  return <section className="panel dashboard-status-panel" aria-labelledby="order-status-title"><header className="panel-header"><h2 id="order-status-title">Order Status</h2></header>{loading ? <p className="loading-text" role="status">Loading order status...</p> : unavailable ? <p className="dashboard-data-message" role="alert">Order status data is unavailable.</p> : !total ? <p className="dashboard-data-message">No order records are available.</p> : <div className="dashboard-status-content"><div className="dashboard-donut" style={{ background: gradient }} role="img" aria-label={`Status breakdown across ${total} orders`}><span><strong>{total.toLocaleString('en-US')}</strong><small>Order records</small></span></div><ul className="dashboard-status-legend">{counts.filter(item => !['pending_payment', 'pending_confirmation'].includes(item.key)).map(item => <li key={item.key}><i style={{ backgroundColor: item.color }} /><span>{item.label}</span><strong>{item.count.toLocaleString('en-US')}</strong></li>)}</ul></div>}</section>;
}

function DashboardOverview({ stats, statsPending, overviewError, navigate, growth, growthLoading, growthError }: { stats: { label: string; value: string; change: string }[]; statsPending: boolean; overviewError: boolean; navigate: (section: Section) => void; growth?: Overview['growth']; growthLoading: boolean; growthError: boolean }) {
  const [selectedOrder, setSelectedOrder] = useState(''), [receiptId, setReceiptId] = useState('');
  const [showDisputes, setShowDisputes] = useState(false);
  const detail = useQuery({queryKey:['admin-order-detail',selectedOrder],enabled:!!selectedOrder,queryFn:()=>api<OrderDetail>(`/admin/orders/${selectedOrder}`)});
  const report = useQuery({ queryKey: ['admin-dashboard-report'], queryFn: () => api<AdminReport>('/admin/reports'), staleTime: 20000, gcTime: 30 * 60 * 1000, refetchInterval: 30000 });
  const auctions = useQuery({ queryKey: ['admin-dashboard-auctions'], queryFn: ({ signal }) => getDashboardAuctions(signal), staleTime: 0, gcTime: 30 * 60 * 1000, refetchInterval: 5000, refetchOnWindowFocus: true });
  const orders = useQuery({ queryKey: ['admin-dashboard-orders'], queryFn: getDashboardOrders, staleTime: 20000, gcTime: 30 * 60 * 1000, refetchInterval: 30000 });
  const disputes = useQuery({ queryKey: ['admin-dashboard-disputes'], queryFn: getDashboardDisputes, staleTime: 20000, gcTime: 30 * 60 * 1000, refetchInterval: 30000 });
  const applications = useQuery({ queryKey: ['admin-dashboard-pending-applications'], queryFn: () => api<SellerApplication[]>('/admin/seller-applications?status=pending&limit=5&offset=0'), staleTime: 20000, gcTime: 30 * 60 * 1000, refetchInterval: 30000 });
  const valueFromStats = (label: string) => stats.find(item => item.label === label)?.value;
  const orderRows = orders.data ?? [];
  const orderCount = (key: 'paid_orders' | 'shipped_orders', matches: (order: DashboardOrder) => boolean) => {
    const count = report.data?.[key];
    if (count !== undefined && count !== null) return String(count);
    return orders.data ? String(orderRows.filter(matches).length) : undefined;
  };
  const openDisputeCount = report.data?.open_disputes ?? (disputes.data
    ? disputes.data.filter(dispute => ['open', 'responded'].includes(dispute.status)).length
    : undefined);
  const rows: { label: string; value?: string; note: string; icon: LucideIcon; tone: 'green' | 'amber' | 'blue' | 'purple' | 'red'; target?: Section }[] = [
    { label: 'Registered accounts', value: valueFromStats('Total Users'), note: 'All system accounts', icon: Users, tone: 'green', target: 'Users' },
    { label: 'Pending Sellers', value: valueFromStats('Pending Sellers'), note: 'Awaiting review', icon: UserCheck, tone: 'amber', target: 'Sellers' },
    { label: 'Active auctions', value: auctions.data ? String(auctions.data.filter(auction => auction.can_bid).length) : undefined, note: 'Currently accepting bids', icon: Gavel, tone: 'green', target: 'Auctions' },
    { label: 'Paid orders', value: orderCount('paid_orders', order => order.payment_status === 'paid'), note: 'Recorded as paid', icon: ClipboardList, tone: 'blue', target: 'Orders' },
    { label: 'Pending commission', value: report.data ? money(report.data.pending_commission) : undefined, note: 'From unpaid order records', icon: Percent, tone: 'purple', target: 'Payments' },
    { label: 'Open disputes', value: openDisputeCount === undefined ? undefined : Number(openDisputeCount).toLocaleString('en-US'), note: 'Open or awaiting a response', icon: ShieldAlert, tone: 'red', target: 'Orders' },
    { label: 'Shipped orders', value: (() => { const count = orderCount('shipped_orders', order => order.status === 'shipped'); return count === undefined ? undefined : Number(count).toLocaleString('en-US'); })(), note: 'Orders currently marked shipped', icon: Truck, tone: 'blue', target: 'Orders' }
  ];
  const orderMetric = (_label: string) => false;
  const isUnavailable = (label: string, value?: string) => orderMetric(label) ? orders.isError && !orders.data : label === 'Registered accounts' || label === 'Pending seller approvals'
    ? overviewError && !stats.length
    : label === 'Paid orders' || label === 'Shipped orders'
      ? value === undefined && orders.isError && report.isError
      : label === 'Open disputes'
        ? value === undefined && disputes.isError && report.isError
      : label === 'Active auctions' ? auctions.isError
      : report.isError;
  const latestOrders = orderRows.slice().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 5);
  const latestApplications = applications.data ?? [];
  return <>
    <section className="metrics dashboard-overview-metrics" aria-label="Marketplace summary">{rows.map(({ label, value, note, icon: Icon, tone, target }) => {
      const loading = orderMetric(label) ? orders.isPending : label === 'Registered accounts' || label === 'Pending seller approvals' ? statsPending : label === 'Active auctions' ? value === undefined && auctions.isPending : label === 'Paid orders' || label === 'Shipped orders' ? value === undefined && (report.isPending || orders.isPending) : label === 'Open disputes' ? value === undefined && (report.isPending || disputes.isPending) : report.isPending;
      const unavailable = isUnavailable(label, value);
      const content = <><span className={`dashboard-metric-icon dashboard-tone-${tone}`}><Icon size={22} /></span><span className="metric-label">{label}</span><strong className={`metric-value ${unavailable ? 'dashboard-unavailable-value' : ''}`}><MetricValue value={unavailable ? 'Unavailable' : value ?? '—'} loading={loading && !unavailable} /></strong><span className="metric-change">{note}</span></>;
      if (label === 'Open disputes') return <button type="button" className="metric-card dashboard-overview-card" key={label} onClick={() => setShowDisputes(true)} aria-label={`Open dispute details: ${value ?? 'loading'}`} aria-haspopup="dialog">{content}</button>;
      return target ? <button type="button" className="metric-card dashboard-overview-card" key={label} onClick={() => navigate(target)} aria-label={`Open ${target}: ${label} ${value ?? 'loading'}`}>{content}</button> : <article className="metric-card dashboard-overview-card" key={label}>{content}</article>;
    })}</section>
    {(report.isError || orders.isError || disputes.isError || applications.isError) && <p className="dashboard-data-message" role="status">Some dashboard figures could not be loaded. Other live data remains available; use Refresh data to retry.</p>}
    <div className="dashboard-grid dashboard-analytics-grid"><GrowthChart data={growth} loading={growthLoading} unavailable={!growth && growthError} />{orders.data ? <OrderStatusPanel orders={orderRows} loading={false} unavailable={false} /> : <OrderStatusPanel orders={[]} loading={orders.isPending} unavailable={orders.isError} />}</div>
    <div className="dashboard-grid dashboard-records-grid">
      <section className="panel dashboard-preview-panel" aria-labelledby="seller-applications-title"><header className="panel-header"><h2 id="seller-applications-title">Seller Applications</h2><button className="dashboard-view-all" onClick={() => navigate('Sellers')}>View all <ChevronRight size={15} /></button></header>{applications.isPending ? <p className="loading-text" role="status">Loading pending applications...</p> : applications.isError ? <p className="dashboard-data-message" role="alert">Seller application data is unavailable.</p> : !latestApplications.length ? <p className="dashboard-data-message">No pending seller applications.</p> : <div className="table-scroll"><table className="dashboard-preview-table"><thead><tr><th>Seller</th><th>Business name</th><th>Date applied</th><th>Status</th><th>Action</th></tr></thead><tbody>{latestApplications.map(application => <tr key={application.id}><td>{application.name}</td><td>{application.business_name}</td><td>{new Date(application.submitted_at).toLocaleDateString()}</td><td><span className="dashboard-status-chip pending">Pending</span></td><td><button className="dashboard-row-action" onClick={() => navigate('Sellers')}>Review</button></td></tr>)}</tbody></table></div>}</section>
      <section className="panel dashboard-preview-panel" aria-labelledby="recent-transactions-title"><header className="panel-header"><h2 id="recent-transactions-title">Recent Transactions</h2><button className="dashboard-view-all" onClick={() => navigate('Orders')}>View all <ChevronRight size={15} /></button></header>{orders.isPending ? <p className="loading-text" role="status">Loading order records...</p> : orders.isError ? <p className="dashboard-data-message" role="alert">Order records are unavailable.</p> : !latestOrders.length ? <p className="dashboard-data-message">No order records yet.</p> : <div className="table-scroll"><table className="dashboard-preview-table transactions-preview-table"><thead><tr><th>Order</th><th>Buyer</th><th>Goods</th><th>Delivery</th><th>Payment</th><th>Status</th><th>Actions</th></tr></thead><tbody>{latestOrders.map(order => <tr key={order.id}><td>#{order.id.slice(0, 8).toUpperCase()}</td><td>{order.address.name}</td><td>{money(order.subtotal)}</td><td>{money(order.delivery_fee)}</td><td>{order.payment_status === 'paid' ? 'Paid' : 'Awaiting payment'}</td><td><span className={`dashboard-status-chip ${order.status}`}>{orderStatuses.find(s => s.key === order.status)?.label || order.status.replaceAll('_', ' ')}</span></td><td><div className="order-action-group"><button className="dashboard-row-action" onClick={()=>setSelectedOrder(order.id)}>View details</button><ConfirmOrderButton order={order}/></div></td></tr>)}</tbody></table></div>}</section>
    </div>
    {selectedOrder && !receiptId && <Modal className="order-details-modal" title="Order details" onClose={()=>setSelectedOrder('')}>{detail.isPending?<p role="status">Loading order details?</p>:detail.isError?<button className="secondary-button" onClick={()=>void detail.refetch()}>Retry order details</button>:detail.data&&<><ConfirmOrderButton order={detail.data}/><OrderDetails order={detail.data} onReceipt={()=>setReceiptId(selectedOrder)}/></>}</Modal>}
    {receiptId && <TransactionReceipt orderId={receiptId} onClose={()=>setReceiptId('')}/>}
    {showDisputes && <Modal className="buyer-disputes-dialog" title="Buyer dispute details" onClose={() => setShowDisputes(false)}><DisputeControls /></Modal>}
  </>;
}

function ActivityTable({ reports = false }: { reports?: boolean }) {
  const query = useQuery({ queryKey: ['admin-overview'], queryFn: getOverview, staleTime: 10000, gcTime: 30 * 60 * 1000, refetchInterval: 10000 });
  const [selected, setSelected] = useState<ActivityItem | null>(null);
  const navigate = useAdminStore(s => s.navigate);
  const activity = query.data?.activity ?? [];
  return <><div className="table-scroll"><table className="activity-table"><thead><tr><th>User</th><th>Action</th><th>Time</th></tr></thead><tbody>{!query.data && <tr><td colSpan={3} role="status">{query.isPending ? 'Loading recent activity...' : 'Activity unavailable. Use Refresh data to reload.'}</td></tr>}{activity.map(item => <tr key={item.id}><td><button className="table-link" onClick={() => setSelected(item)}>{reports && <ProfileAvatar photo={item.photo} name={item.user} className="activity-initial" />}{item.user}</button></td><td>{item.action}</td><td className="time-cell"><time dateTime={item.time}>{new Date(item.time).toLocaleString()}</time></td></tr>)}{!!query.data && activity.length === 0 && <tr><td colSpan={3}>No recorded activity yet.</td></tr>}</tbody></table></div>{selected && <Modal title="Activity Details" onClose={() => setSelected(null)}><dl className="details-list"><div><dt>User</dt><dd>{selected.user}</dd></div><div><dt>Action</dt><dd>{selected.action}</dd></div><div><dt>Record</dt><dd>{selected.recordId}</dd></div><div><dt>Time</dt><dd>{selected.time}</dd></div></dl><p className="muted-note">Stored platform activity.</p><button className="primary-button" onClick={() => { navigate(selected.section); setSelected(null); }}>View {selected.section}<ArrowUpRight size={16} /></button></Modal>}</>;
}

export function Dashboard({ reports = false }: { reports?: boolean }) {
  const query = useQuery({ queryKey: ['admin-overview'], queryFn: getOverview, staleTime: 10000, gcTime: 30 * 60 * 1000, refetchInterval: 10000 });
  const summary = useQuery({ queryKey: ['admin-overview-summary'], queryFn: getOverviewSummary, staleTime: 20000, gcTime: 30 * 60 * 1000, refetchInterval: 10000 });
  const client = useQueryClient();
  const statsData = summary.data?.stats ?? query.data?.stats;
  const statsPending = !statsData && summary.isPending;
  const refreshing = query.isFetching || summary.isFetching;
  const refresh = () => { void summary.refetch(); void query.refetch(); if (!reports) void client.invalidateQueries({ predicate: query => String(query.queryKey[0]).startsWith('admin-dashboard') }); };
  const navigate = useAdminStore(s => s.navigate);
  const name = useAdminStore(s => s.preferences.name);
  const firstName = name.trim().split(/\s+/)[0] || 'Admin';
  const greetingName = firstName.charAt(0).toLocaleUpperCase() + firstName.slice(1).toLocaleLowerCase();
  const stats = statsData ?? ['Total Users', 'Total Products', 'Pending Sellers', 'Approved Sellers'].map(label => ({ label, value: '—', change: statsPending ? 'Loading...' : 'Unavailable' }));
  return <div className={reports ? 'reports-content' : 'dashboard-content'}>
    <header className="dashboard-topbar"><div className="dashboard-greeting"><span className="greeting-copy"><strong>Hi, {greetingName}</strong>{reports && <small>Welcome back to your admin dashboard</small>}</span></div><div className="dashboard-topbar-actions">{!reports && <button type="button" className="secondary-button dashboard-logout-button" aria-label="Logout" title="Logout" onClick={() => { const token = useAdminSession.getState().token; useAdminSession.setState({token:'', user:null}); client.clear(); useAdminStore.getState().setSidebarOpen(false); void api('/auth/logout', {method:'POST',body:'{}'}, token).catch(() => {}); }}><LogOut size={18} aria-hidden="true" /><span>Logout</span></button>}<AdminNotifications /><button className="dashboard-account" onClick={() => navigate('Settings')}><AdminAvatar /><span>Admin</span></button></div></header>
    {!reports && <header className="page-heading dashboard-heading"><div><h1>Dashboard</h1><p>Overview of your marketplace</p></div><button className="secondary-button" disabled={refreshing} onClick={refresh}><RefreshCw size={16} />{refreshing ? 'Refreshing...' : 'Refresh data'}</button></header>}
    {reports && <header className="page-heading report-heading"><div><p className="eyebrow">PLATFORM OVERVIEW</p><h1>Reports</h1><p>Growth and activity across your auction platform.</p></div></header>}
    {(query.isError || summary.isError) && reports && <div className="dashboard-load-message" role="alert"><span>{query.data ? 'Could not refresh dashboard data. Showing the last loaded data.' : 'Could not load dashboard data.'}</span><button className="secondary-button" disabled={refreshing} onClick={refresh}><RefreshCw size={16} />Try again</button></div>}
    {reports ? <><section aria-busy={statsPending} className="metrics report-metrics" aria-label="Platform summary">{stats.map((stat, i) => { const Icon = reportIcons[i] || Users; return <button type="button" className="metric-card metric-card-button report-metric-card" key={stat.label} onClick={() => navigate(metricDestinations[i])} aria-label={`Open ${metricDestinations[i]}: ${stat.value}`}><span className={`dashboard-metric-icon metric-tone-${i}`}><Icon size={25} /></span><span className="metric-label">{stat.label}</span><strong className="metric-value"><MetricValue value={stat.value} loading={statsPending} /></strong><span className="metric-change">{stat.change}<ChevronRight size={14} className="metric-chevron" /></span></button>; })}</section><div className="dashboard-grid report-grid"><GrowthChart data={query.data?.growth} loading={query.isPending} unavailable={!query.data && query.isError} /><section className="panel activity-panel" aria-labelledby="activity-title"><header className="panel-header"><div className="activity-heading"><span className="activity-heading-icon"><Activity size={20} /></span><div><h2 id="activity-title">Recent Activity</h2><p>Latest actions on your platform.</p></div></div><span className="live-dot" title="Stored activity" /></header><ActivityTable reports /></section></div></> : <DashboardOverview stats={statsData ?? []} statsPending={statsPending} overviewError={summary.isError || query.isError} navigate={navigate} growth={query.data?.growth} growthLoading={query.isPending} growthError={query.isError} />}
    {!reports && <footer className="dashboard-footer"><span><i />Connected workspace</span><span>Online Auction Platform</span></footer>}
  </div>;
}
