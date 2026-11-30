import { MetricValue } from '../components/MetricValue';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Menu, Repeat2, Search, ShoppingCart, UserPlus, Users } from 'lucide-react';
import { api } from '../api';
import type { RecordItem } from '../data/mock';
import { AdminNotifications } from '../components/AdminNotifications';
import { Modal } from '../components/Modal';
import { useAdminStore } from '../store/useAdminStore';

type BuyerOrder = { id: string; customer_id: string; created_at: string; status: string; payment_status: string; total: string; active_total: string; address: { address?: string; area?: string; name: string } };
type OrderPage = { items: BuyerOrder[]; total: number };
type SellerAccountReference = { user_id: string };
type BuyerAccount = RecordItem & { saved_address?: string | null; saved_area?: string | null; order_address?: string | null; order_area?: string | null };
export async function getBuyerAccounts() {
  const rows: BuyerAccount[] = [];
  for (let offset = 0; ; offset += 200) {
    const batch = await api<BuyerAccount[]>(`/admin/buyers?limit=200&offset=${offset}`);
    rows.push(...batch);
    if (batch.length < 200) return rows;
  }
}
export async function getSellerAccountIds() {
  const ids = new Set<string>();
  for (let offset = 0; ; offset += 200) {
    const batch = await api<SellerAccountReference[]>(`/admin/seller-applications?limit=200&offset=${offset}`);
    for (const seller of batch) ids.add(seller.user_id);
    if (batch.length < 200) return ids;
  }
}
export async function getBuyerOrders() {
  const rows: BuyerOrder[] = [];
  for (let offset = 0; ; offset += 100) {
    const batch = await api<OrderPage>(`/admin/orders?limit=100&offset=${offset}`);
    rows.push(...batch.items);
    if (rows.length >= batch.total) return rows;
    if (!batch.items.length) throw new Error('Incomplete order data. Please retry.');
  }
}
const currency = (cents: number) => (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
export function buyerActivity(accounts: BuyerAccount[], orders: BuyerOrder[], now = new Date()) {
  const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const nextMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return accounts.map(account => {
    const history = orders.filter(order => order.customer_id === account.id).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const purchases = history.filter(order => order.status !== 'cancelled');
    const monthly = purchases.filter(order => Date.parse(order.created_at) >= month && Date.parse(order.created_at) < nextMonth);
    const spent = purchases.filter(order => order.payment_status === 'paid').reduce((sum, order) => sum + Math.round(Number(order.active_total ?? order.total) * 100), 0);
    const joinedAt = account.created_at ? Date.parse(account.created_at) : Number.NaN;
    const joinedThisMonth = Number.isFinite(joinedAt) && joinedAt >= month && joinedAt < nextMonth;
    const address = [account.saved_address, account.saved_area].filter(Boolean).join(', ')
      || [account.order_address || history[0]?.address?.address, account.order_area || history[0]?.address?.area].filter(Boolean).join(', ')
      || 'Not provided';
    return { ...account, history, monthly: monthly.length, spent, joinedThisMonth, address, location: history[0]?.address?.area || 'Unavailable' };
  });
}
export function Buyers() {
  const { setSidebarOpen } = useAdminStore();
  const accounts = useQuery({ queryKey: ['admin-buyer-accounts'], queryFn: getBuyerAccounts, refetchInterval: 30000 });
  // The existing buyer endpoint returns all profiles; use seller applications
  // to keep seller accounts out of this buyer-only view without backend changes.
  const sellerIds = useQuery({ queryKey: ['seller-account-ids-for-buyers'], queryFn: getSellerAccountIds, refetchInterval: 30000 });
  const orders = useQuery({ queryKey: ['admin-buyer-orders'], queryFn: getBuyerOrders, refetchInterval: 30000 });
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('all'), [sort, setSort] = useState('name'), [page, setPage] = useState(0), [selected, setSelected] = useState<string | null>(null);
  function selectCard(value: string) {
    setFilter(value); setSearch(''); setPage(0);
    document.querySelector('.buyers-page .records-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const buyerAccounts = (accounts.data || []).filter(account => !sellerIds.data?.has(account.id));
  const buyers = buyerActivity(buyerAccounts, orders.data || []);
  const activityReady = !!orders.data;
  const ready = !!accounts.data && !!sellerIds.data;
  const filtered = buyers.filter(buyer => `${buyer.name} ${buyer.detail}`.toLowerCase().includes(search.trim().toLowerCase()) && (filter === 'all' || (filter === 'new' ? buyer.joinedThisMonth : activityReady && (filter === 'purchasing' ? buyer.monthly > 0 : buyer.monthly > 1)))).sort((a, b) => sort === 'spent' ? b.spent - a.spent : sort === 'orders' ? b.history.length - a.history.length : a.name.localeCompare(b.name));
  const pages = Math.max(1, Math.ceil(filtered.length / 7)), currentPage = Math.min(page, pages - 1);
  const rows = filtered.slice(currentPage * 7, currentPage * 7 + 7);
  const detail = buyers.find(buyer => buyer.id === selected);
  const amount = (value: number, needsOrders = false) => !ready || (needsOrders && !activityReady) ? accounts.isError || sellerIds.isError || (needsOrders && orders.isError) ? 'Unavailable' : '\u2014' : value.toLocaleString('en-US');
  function exportBuyers() {
    const fields = [['Buyer', 'Email', 'Address', 'Date Joined', 'Orders', 'Total Spent (SLE)'], ...filtered.map(buyer => [buyer.name, buyer.detail, buyer.address, buyer.created_at ? new Date(buyer.created_at).toLocaleDateString('en-US') : 'Unavailable', activityReady ? String(buyer.history.length) : 'Unavailable', activityReady ? currency(buyer.spent) : 'Unavailable'])];
    const csv = fields.map(row => row.map(value => '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = 'buyers.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="buyers-page">
    <header className="dashboard-topbar"><div className="dashboard-greeting"><button className="icon-button dashboard-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={22} /></button><span className="greeting-copy"><strong>Buyer</strong></span></div><div className="dashboard-topbar-actions"><AdminNotifications /></div></header>
    <header className="page-heading"><div><h1>Buyers</h1><p>View customer accounts and purchasing activity</p></div><button className="secondary-button" disabled={!ready} onClick={exportBuyers}><Download size={16} />Export</button></header>
    <div className="reports-content buyer-metrics"><section className="metrics report-metrics" aria-label="Buyer summary">{[
      { filterValue: 'all', label: 'Registered Buyers', value: amount(buyers.length), caption: 'All time', Icon: Users, tone: 'total', hint: 'Buyer accounts only; seller applicants are excluded.' },
      { filterValue: 'new', label: 'New Buyers', value: ready ? buyers.filter(buyer => buyer.joinedThisMonth).length.toLocaleString('en-US') : accounts.isError || sellerIds.isError ? 'Unavailable' : '\u2014', caption: '', Icon: UserPlus, tone: 'pending', hint: 'Buyer accounts registered this calendar month (UTC).' },
      { filterValue: 'purchasing', label: 'Purchasing Buyers', value: amount(buyers.filter(buyer => buyer.monthly > 0).length, true), caption: '', Icon: ShoppingCart, tone: 'purchasing', hint: 'Buyers with a non-cancelled order placed this calendar month (UTC).' },
      { filterValue: 'repeat', label: 'Repeat Buyers', value: amount(buyers.filter(buyer => buyer.monthly > 1).length, true), caption: '', Icon: Repeat2, tone: 'repeat', hint: 'Buyers with two or more non-cancelled orders placed this calendar month (UTC).' }
    ].map(({ filterValue, label, value, caption, Icon, hint }, index) => <button type="button" className={`metric-card metric-card-button report-metric-card ${filter === filterValue ? 'is-selected' : ''}`} key={label} title={hint} aria-pressed={filter === filterValue} disabled={filterValue === 'all' ? !ready : filterValue === 'new' ? !ready : !ready || !activityReady} onClick={() => selectCard(filterValue)}><span className={`dashboard-metric-icon metric-tone-${index}`}><Icon size={25} /></span><span className="metric-label">{label}</span><strong className={`metric-value ${value === 'Unavailable' ? 'buyer-count-unavailable' : ''}`}><MetricValue value={value} loading={value === '\u2014'} /></strong>{caption && <span className="metric-change">{caption}</span>}</button>)}</section></div>
    <section className="panel records-panel"><h2 className="buyer-panel-title">Buyer Management</h2><div className="records-toolbar"><label className="search-field"><Search size={17} /><input aria-label="Search by buyer name or email" placeholder="Search by buyer name or email..." value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} /></label><select aria-label="Filter buyers" value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}><option value="all">All buyers</option><option value="new">New buyers this month</option><option value="purchasing" disabled={!activityReady}>Purchasing buyers</option><option value="repeat" disabled={!activityReady}>Repeat buyers</option></select><select aria-label="Sort buyers" value={sort} onChange={event => { setSort(event.target.value); setPage(0); }}><option value="newest" disabled>Newest first</option><option value="name">Name A–Z</option><option value="orders" disabled={!activityReady}>Most orders</option><option value="spent" disabled={!activityReady}>Highest spent</option></select></div>
    {accounts.isPending || sellerIds.isPending ? <p className="loading-text">Loading buyers...</p> : accounts.isError || sellerIds.isError ? <p className="field-error" role="alert">Could not confirm buyer and seller accounts. <button onClick={() => { void accounts.refetch(); void sellerIds.refetch(); }}>Retry</button></p> : <>
      {orders.isError && <p className="field-error" role="alert">Purchase activity unavailable. <button onClick={() => void orders.refetch()}>Retry</button></p>}
      <div className="table-scroll"><table className="records-table"><thead><tr><th>Buyer</th><th>Address</th><th>Date Joined</th><th>Orders</th><th>Total Spent (SLE)</th><th>Action</th></tr></thead><tbody>{rows.map(buyer => <tr key={buyer.id}><td><div className="buyer-identity"><ProfileAvatar photo={buyer.photo} name={buyer.name} className="buyer-initials" /><span><strong>{buyer.name}</strong><small>{buyer.detail}</small></span></div></td><td title="Saved buyer address, or most recent delivery address">{buyer.address}</td><td>{buyer.created_at ? new Date(buyer.created_at).toLocaleDateString('en-US') : 'Unavailable'}</td><td>{activityReady ? buyer.history.length : '—'}</td><td title="Paid, non-cancelled order totals only">{activityReady ? currency(buyer.spent) : '—'}</td><td><button className="buyer-row-action" aria-label={`View ${buyer.name}`} onClick={() => setSelected(buyer.id)}>View</button></td></tr>)}</tbody></table>{!rows.length && <p className="empty-state">No matching buyers.</p>}</div>
      <div className="records-footer"><span>Showing {filtered.length ? currentPage * 7 + 1 : 0}–{Math.min((currentPage + 1) * 7, filtered.length)} of {filtered.length.toLocaleString('en-US')} buyers</span><div className="buyer-pagination"><button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>{Array.from(new Set([0, currentPage - 1, currentPage, currentPage + 1, pages - 1].filter(value => value >= 0 && value < pages))).sort((a, b) => a - b).map((value, index, values) => <span key={value}>{index > 0 && value - values[index - 1] > 1 && <span className="buyer-page-gap">…</span>}<button aria-label={`Page ${value + 1}`} aria-current={value === currentPage ? 'page' : undefined} onClick={() => setPage(value)}>{value + 1}</button></span>)}<button disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>Next</button></div></div>
    </>}</section>
    <aside className="buyer-approval-note"><Users size={25} /><div><strong>Buyer account details</strong><p>Address uses the saved preferred address or latest delivery address. “Not provided” means no address is on file. Open a buyer profile to review orders and activity.</p></div></aside>
    {detail && <Modal className="buyer-details-dialog" title={detail.name} onClose={() => setSelected(null)}><dl className="details-list">{Object.entries({ Email: detail.detail, 'Account ID': detail.id, Status: detail.status, Address: detail.address, 'Date Joined': detail.created_at ? new Date(detail.created_at).toLocaleDateString('en-US') : 'Unavailable', Orders: activityReady ? detail.history.length : 'Unavailable', 'Total Spent (SLE)': activityReady ? currency(detail.spent) : 'Unavailable' }).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl><h3>Orders</h3>{!activityReady ? <p>Order history unavailable.</p> : !detail.history.length ? <p>No orders yet.</p> : <ul className="buyer-order-list">{detail.history.map(order => <li key={order.id}>{new Date(order.created_at).toLocaleDateString('en-US')} · {order.id} · {order.status.replaceAll('_', ' ')} · {order.payment_status} · SLE {currency(Math.round(Number(order.total) * 100))}</li>)}</ul>}<p className="muted-note">Address uses the buyer's saved preferred address when available, otherwise their most recent delivery address. Spending includes paid orders only. Auction bid history and additional account activity are not available through the existing admin API.</p><div className="modal-actions"><button className="secondary-button" onClick={() => setSelected(null)}>Close details</button></div></Modal>}
  </div>;
}

