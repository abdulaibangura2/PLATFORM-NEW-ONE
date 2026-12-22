import { MetricValue } from '../components/MetricValue';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Download, Eye, Gavel, Mail, MapPin, Menu, Phone, Search, ShieldBan, ShoppingBag, Trophy, UserCheck, UserRound, Users, Wallet, X } from 'lucide-react';
import { api } from '../api';
import type { RecordItem } from '../data/mock';
import { AdminNotifications } from '../components/AdminNotifications';
import { Modal } from '../components/Modal';
import { TransactionReceipt } from '../components/TransactionReceipt';
import { useAdminStore } from '../store/useAdminStore';

type BuyerOrder = { id: string; customer_id: string; created_at: string; status: string; payment_status: string; total: string; active_total: string; address: { address?: string; area?: string; name: string } };
type OrderPage = { items: BuyerOrder[]; total: number };
type SellerAccountReference = { user_id: string };
type BuyerAccount = RecordItem & { saved_address?: string | null; saved_area?: string | null; order_address?: string | null; order_area?: string | null; checkout_address?: string | null; checkout_area?: string | null };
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
export async function getProtectedAdminIds() {
  const ids = new Set<string>();
  for (let offset = 0; ; offset += 200) {
    const batch = await api<RecordItem[]>(`/admin/records/Admins?limit=200&offset=${offset}`);
    batch.forEach(account => ids.add(account.id));
    if (batch.length < 200) return ids;
  }
}
export async function saveBuyerRestriction(id: string, blocked: boolean, reason: string) {
  const note = reason.trim();
  if (!note) throw new Error('Enter a reason for this account change.');
  const result = await api<{user_id: string; blocked: boolean}>(`/admin/users/${encodeURIComponent(id)}/restriction`, {
    method:'POST', body:JSON.stringify({blocked, reason:note})
  });
  if (result.user_id !== id || result.blocked !== blocked) throw new Error('The account status could not be confirmed. Refresh and try again.');
  return result;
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
    const addressParts = [
      ...history.map(order => [order.address?.address, order.address?.area]),
      [account.order_address, account.order_area],
      [account.saved_address, account.saved_area],
      [account.checkout_address, account.checkout_area]
    ].find(([street]) => street?.trim());
    const address = addressParts?.map(part => part?.trim()).filter(Boolean).join(', ') || 'Not provided';
    return { ...account, history, monthly: monthly.length, spent, joinedThisMonth, address, location: history[0]?.address?.area || 'Unavailable' };
  });
}
export function Buyers() {
  const { setSidebarOpen } = useAdminStore();
  const client = useQueryClient();
  const accounts = useQuery({ queryKey: ['admin-buyer-accounts'], queryFn: getBuyerAccounts, staleTime: 0, refetchOnMount: 'always', refetchInterval: 5000, refetchIntervalInBackground: true });
  const sellerIds = useQuery({ queryKey: ['seller-account-ids-for-buyers'], queryFn: getSellerAccountIds, refetchInterval: 30000 });
  const adminIds = useQuery({queryKey:['admin-account-ids-for-buyers'], queryFn:getProtectedAdminIds, refetchInterval:30000});
  const orders = useQuery({ queryKey: ['admin-buyer-orders'], queryFn: getBuyerOrders, staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: 'always', refetchInterval: 5000, refetchIntervalInBackground: true });
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('all'), [sort, setSort] = useState('name');
  const [page, setPage] = useState(0), [pageSize, setPageSize] = useState(10), [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState('Overview'), [receiptId, setReceiptId] = useState('');
  const [restriction, setRestriction] = useState<{id: string; name: string; blocked: boolean} | null>(null);
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const submitting = useRef(false);
  const ready = !!accounts.data && !!sellerIds.data && !!adminIds.data;
  const activityReady = !!orders.data;
  const buyers = buyerActivity((accounts.data || []).filter(account => !sellerIds.data?.has(account.id) && !adminIds.data?.has(account.id)), orders.data || []);
  const suspended = (status: string) => status === 'Restricted';
  const filtered = buyers.filter(buyer => `${buyer.name} ${buyer.detail} ${buyer.id}`.toLowerCase().includes(search.trim().toLowerCase()) && (filter === 'all' || (filter === 'suspended' ? suspended(buyer.status) : !suspended(buyer.status)))).sort((a, b) => sort === 'spent' ? b.spent - a.spent : sort === 'orders' ? b.history.length - a.history.length : sort === 'newest' ? (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0) : a.name.localeCompare(b.name));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize)), currentPage = Math.min(page, pages - 1);
  const rows = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const detail = ready ? buyers.find(buyer => buyer.id === selected) : undefined;
  const failed = accounts.isError || sellerIds.isError || adminIds.isError;
  const date = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'}) : 'Unavailable';
  const money = (cents: number) => `SLE ${(cents / 100).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2})}`;
  const statusLabel = (status: string) => suspended(status) ? 'Suspended' : status;
  const statusBadge = (status: string) => <span className={`buyer-status ${suspended(status) ? 'is-suspended' : status === 'Active' ? 'is-active' : ''}`}><i />{statusLabel(status)}</span>;
  function chooseStatus(value: string) { setFilter(value); setPage(0); }
  function selectBuyer(id: string) { setSelected(id); setTab('Overview'); setNotice(''); }
  function exportBuyers() {
    const fields = [['Buyer', 'Account ID', 'Address', 'Date Joined', 'Orders', 'Total Spent (SLE)', 'Status'], ...filtered.map(buyer => [buyer.name, buyer.id, buyer.address, date(buyer.created_at), activityReady ? String(buyer.history.length) : 'Unavailable', activityReady ? currency(buyer.spent) : 'Unavailable', statusLabel(buyer.status)])];
    const csv = fields.map(row => row.map(value => '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], {type:'text/csv;charset=utf-8;'}));
    const link = document.createElement('a'); link.href = url; link.download = 'buyers.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function changeRestriction() {
    if (!restriction || submitting.current) return;
    if (!reason.trim()) {setError('Enter a reason before confirming this account change.');return;}
    submitting.current = true;
    setBusy(true); setError('');
    try {
      await saveBuyerRestriction(restriction.id, restriction.blocked, reason);
      await client.cancelQueries({queryKey:['admin-buyer-accounts']});
      client.setQueryData<BuyerAccount[]>(['admin-buyer-accounts'], rows => rows?.map(row => row.id === restriction.id ? {...row,status:restriction.blocked ? 'Restricted' : 'Active'} : row));
      setNotice(`${restriction.name}'s account has been ${restriction.blocked ? 'suspended' : 'reactivated'}.`);
      void client.invalidateQueries({queryKey:['admin-buyer-accounts']});
      void client.invalidateQueries({queryKey:['admin-overview']});
      void client.invalidateQueries({queryKey:['admin-notifications']});
      setRestriction(null); setReason('');
    } catch (exc) { setError(exc instanceof Error ? exc.message : 'Could not update buyer status.'); }
    finally { submitting.current = false; setBusy(false); }
  }
  const shownOrders = detail?.history.filter(order => tab === 'Payments' ? order.payment_status === 'paid' : tab === 'Receipts' ? order.payment_status === 'paid' : true) || [];
  return <div className="buyers-page buyer-management">
    <header className="dashboard-topbar"><div className="dashboard-greeting"><button className="icon-button dashboard-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={22}/></button><span className="greeting-copy"><strong>Buyers</strong></span></div><div className="dashboard-topbar-actions"><AdminNotifications/></div></header>
    <div className={`buyer-management-layout ${detail ? 'has-detail' : ''}`}>
    <div className="buyer-management-main">
      <header className="buyer-management-heading"><div><h1>Buyer Management</h1><p>Manage registered buyers and monitor their activity.</p></div><span className="buyer-sync"><i/>Connected records</span></header>
      <section className="buyer-overview-cards" aria-label="Buyer summary">{[
        {label:'Total Buyers', count:buyers.length, value:'all', Icon:Users, tone:'blue'},
        {label:'Active Buyers', count:buyers.filter(b => b.status === 'Active').length, value:'active', Icon:UserCheck, tone:'green'},
        {label:'Suspended Buyers', count:buyers.filter(b => suspended(b.status)).length, value:'suspended', Icon:ShieldBan, tone:'red'}
      ].map(({label,count,value,Icon,tone}) => <button key={value} type="button" className={`buyer-overview-card ${tone} ${filter === value ? 'selected' : ''}`} aria-pressed={filter === value} disabled={!ready} onClick={() => chooseStatus(value)}><span className="buyer-overview-icon"><Icon size={24}/></span><span><span className="buyer-overview-label">{label}</span><strong><MetricValue value={ready ? count.toLocaleString('en-US') : failed ? 'Unavailable' : '\u2014'} loading={!ready && !failed}/></strong></span></button>)}</section>
      <section className="panel records-panel buyer-management-panel" aria-label="Buyer records">
        <div className="records-toolbar"><label className="search-field"><Search size={17}/><input aria-label="Search buyers" placeholder="Search by buyer name, email or ID..." value={search} onChange={e => {setSearch(e.target.value);setPage(0);}}/></label><select aria-label="Filter buyers" value={filter} onChange={e => chooseStatus(e.target.value)}><option value="all">All Buyers</option><option value="active">Active Buyers</option><option value="suspended">Suspended Buyers</option></select><select aria-label="Sort buyers" value={sort} onChange={e => {setSort(e.target.value);setPage(0);}}><option value="name">Sort: Name A–Z</option><option value="newest">Sort: Newest first</option><option value="orders" disabled={!activityReady}>Sort: Most orders</option><option value="spent" disabled={!activityReady}>Sort: Highest spent</option></select><button className="buyer-export" disabled={!ready || failed} onClick={exportBuyers}><Download size={15}/>Export</button></div>
        {failed && <p className="buyer-data-alert" role="alert">{ready ? 'Buyer records could not refresh. Showing the last loaded records.' : 'Could not load buyer records.'} <button onClick={() => {void accounts.refetch();void sellerIds.refetch();void adminIds.refetch();}}>Retry</button></p>}
        {orders.isError && <p className="buyer-data-alert" role="alert">{activityReady ? 'Order activity could not refresh. Showing the last loaded figures.' : 'Order activity is unavailable.'} <button onClick={() => void orders.refetch()}>Retry</button></p>}
        {!ready ? !failed && <p className="loading-text">Loading buyer records...</p> : <>
        <div className="table-scroll"><table className="records-table"><thead><tr><th scope="col">Photo</th><th scope="col">Name</th><th>Address</th><th>Date Joined</th><th>Orders</th><th>Total Spent (SLE)</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map(buyer => <tr key={buyer.id} className={selected === buyer.id ? 'buyer-selected-row' : ''}><td className="buyer-photo-cell"><ProfileAvatar photo={buyer.photo} name={buyer.name} className="buyer-initials"/></td><td><div className="buyer-identity"><strong>{buyer.name}</strong></div></td><td><span className="buyer-address"><MapPin size={13}/>{buyer.address}</span></td><td><span className="buyer-date"><CalendarDays size={13}/>{date(buyer.created_at)}</span></td><td className="buyer-numeric">{activityReady ? buyer.history.length : 'Unavailable'}</td><td className="buyer-numeric" title="Paid, non-cancelled order records only">{activityReady ? currency(buyer.spent) : 'Unavailable'}</td><td>{statusBadge(buyer.status)}</td><td><button className="buyer-row-action" aria-label={`View ${buyer.name}`} aria-expanded={selected === buyer.id} onClick={() => selectBuyer(buyer.id)}><Eye size={14}/>View</button></td></tr>)}</tbody></table>{!rows.length && <div className="empty-state"><Users size={30}/><h2>No matching buyers</h2><p>{search || filter !== 'all' ? 'Try another search or status filter.' : 'Buyer accounts will appear here when registered.'}</p></div>}</div>
        <div className="records-footer"><span>Showing {filtered.length ? currentPage * pageSize + 1 : 0}–{Math.min((currentPage + 1) * pageSize, filtered.length)} of {filtered.length.toLocaleString('en-US')} buyers</span><div className="buyer-pagination"><label>Rows per page: <select aria-label="Rows per page" value={pageSize} onChange={e => {setPageSize(Number(e.target.value));setPage(0);}}>{[5,10,25,50].map(n => <option key={n} value={n}>{n}</option>)}</select></label><button aria-label="Previous page" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16}/></button><span className="buyer-current-page">{currentPage + 1}</span><button aria-label="Next page" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16}/></button></div></div>
        </>}
      </section>
      <p className="buyer-records-note">Order activity refreshes every 5 seconds. Total spent includes paid, non-cancelled Monime order records.</p>
    </div>
    {detail && <aside className="buyer-profile-panel" aria-label={`${detail.name} buyer profile`}>
      {notice && <p className="buyer-action-success" role="status">{notice}</p>}<header className="buyer-profile-header"><ProfileAvatar photo={detail.photo} name={detail.name} className="buyer-profile-avatar" eager/><div><h2>{detail.name}</h2><span className="buyer-profile-id" title={detail.id}>Buyer ID: {detail.id}</span>{statusBadge(detail.status)}<span className="buyer-member-date"><CalendarDays size={12}/>Member since {date(detail.created_at)}</span></div><button className="icon-button" aria-label="Close buyer profile" onClick={() => setSelected(null)}><X size={17}/></button></header>
      <div className="buyer-profile-tabs" role="tablist" aria-label="Buyer activity">{['Overview','Orders','Payments','Receipts'].map(value => <button key={value} role="tab" aria-selected={tab === value} id={`buyer-tab-${value}`} aria-controls="buyer-profile-content" onClick={() => setTab(value)}>{value}</button>)}</div>
      <div id="buyer-profile-content" role="tabpanel" aria-labelledby={`buyer-tab-${tab}`} tabIndex={0}>
      {tab === 'Overview' ? <>
        <div className="buyer-profile-metrics">{[
          {label:'Total Orders',value:activityReady ? String(detail.history.length) : 'Unavailable',Icon:ShoppingBag,tone:'blue'},
          {label:'Total Spent',value:activityReady ? money(detail.spent) : 'Unavailable',Icon:Wallet,tone:'green'}
        ].map(({label,value,Icon,tone}) => <div key={label} className={`buyer-profile-metric ${tone}`}><Icon size={21}/><span><small>{label}</small><strong>{value}</strong></span></div>)}</div>
        <h3>Personal information</h3><dl className="buyer-personal-info">{[
          {label:'Full name',value:detail.name,Icon:UserRound}, {label:'Email address',value:detail.detail,Icon:Mail},
          {label:'Phone number',value:'Unavailable',Icon:Phone}, {label:'Delivery address',value:detail.address,Icon:MapPin},
          {label:'Date registered',value:date(detail.created_at),Icon:CalendarDays}
        ].map(({label,value,Icon}) => <div key={label}><dt><Icon size={14}/>{label}</dt><dd>{value}</dd></div>)}<div><dt><UserCheck size={14}/>Account status</dt><dd>{statusBadge(detail.status)}</dd></div></dl>
      </> : tab === 'Bids' ? <div className="buyer-tab-empty"><Gavel size={28}/><h3>Bid history unavailable</h3><p>The connected admin API does not supply buyer bid history or auction wins.</p></div> : !activityReady ? <p className="buyer-data-alert">Order activity is unavailable.</p> : !shownOrders.length ? <div className="buyer-tab-empty"><ShoppingBag size={28}/><h3>No {tab.toLowerCase()} yet</h3><p>Connected records will appear here when available.</p></div> : <div className="buyer-profile-orders">{shownOrders.map(order => <article key={order.id}><div><strong title={order.id}>Order {order.id.slice(0,8)}</strong><small>{date(order.created_at)}</small></div><b>{money(Math.round(Number(order.active_total ?? order.total) * 100))}</b><span>{order.status.replaceAll('_',' ')} · {order.payment_status}</span>{tab === 'Receipts' && <button className="buyer-row-action" onClick={() => setReceiptId(order.id)}>View receipt</button>}</article>)}</div>}
      </div>
      <footer className="buyer-profile-footer"><button className={suspended(detail.status) ? 'buyer-reactivate' : 'buyer-suspend'} disabled={busy || failed} onClick={() => {setRestriction({id:detail.id,name:detail.name,blocked:!suspended(detail.status)});setReason('');setError('');}}><ShieldBan size={15}/>{suspended(detail.status) ? 'Reactivate account' : 'Suspend account'}</button></footer>
    </aside>}
    </div>
    {restriction && <Modal title={`${restriction.blocked ? 'Suspend' : 'Reactivate'} buyer account`} className="buyer-restriction-dialog" onClose={() => !busy && setRestriction(null)}>
      <form onSubmit={event => {event.preventDefault();void changeRestriction();}}>
        <div className={`buyer-restriction-intro ${restriction.blocked ? 'suspending' : 'reactivating'}`}><ShieldBan size={26}/><div><strong>{restriction.name}</strong><p>{restriction.blocked ? 'This buyer will lose access to marketplace activity until the account is reactivated.' : 'This buyer will regain access to marketplace activity.'}</p></div></div>
        <label className="buyer-restriction-reason" htmlFor="buyer-restriction-note">Reason for this change <span>(required)</span><textarea id="buyer-restriction-note" required autoFocus disabled={busy} value={reason} maxLength={1000} aria-describedby="buyer-restriction-help" onChange={e => {setReason(e.target.value);setError('');}} placeholder="Explain why you are changing this buyer's access"/></label>
        <p id="buyer-restriction-help" className="buyer-restriction-help">A reason is required to save the account change.</p>
        {error && <p role="alert" className="field-error">{error}</p>}
        <div className="modal-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => setRestriction(null)}>Cancel</button><button type="submit" className={restriction.blocked ? 'buyer-confirm-suspend' : 'primary-button'} disabled={busy || !reason.trim()}>{busy ? 'Saving changes...' : restriction.blocked ? 'Suspend buyer' : 'Reactivate buyer'}</button></div>
      </form>
    </Modal>}
    {receiptId && <TransactionReceipt orderId={receiptId} onClose={() => setReceiptId('')}/>}
  </div>;
}
