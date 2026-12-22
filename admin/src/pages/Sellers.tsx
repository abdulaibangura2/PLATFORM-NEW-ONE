import { MetricValue } from '../components/MetricValue';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Search, UserPlus, CircleCheck, Users, ShieldBan, ShieldCheck, Menu } from 'lucide-react';
import { api } from '../api';
import { Modal } from '../components/Modal';
import { AdminNotifications } from '../components/AdminNotifications';
import { useAdminStore } from '../store/useAdminStore';

type Application = { photo?: string; id: string; user_id: string; name: string; email: string; business_name: string; phone: string; address: string; description: string; status: string; submitted_at: string; review_reason: string; reviewed_at: string | null };
type SellerSummary = { total: number; pending: number; approved: number; rejected: number };
export function Sellers() {
  const client = useQueryClient();
  const { setSidebarOpen } = useAdminStore();
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState(''), [search, setSearch] = useState(''), [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const summary = useQuery({ queryKey: ['seller-application-summary'], queryFn: () => api<SellerSummary>('/admin/seller-applications/summary'), staleTime: 10000, refetchInterval: 10000 });
  const query = useQuery({ queryKey: ['seller-applications', 'all'], queryFn: async () => {
    const applications: Application[] = [];
    for (let offset = 0; ; offset += 200) {
      const batch = await api<Application[]>(`/admin/seller-applications?limit=200&offset=${offset}`);
      applications.push(...batch);
      if (batch.length < 200) return applications;
    }
  }, refetchInterval: 10000, structuralSharing: true });
  const detail = useQuery({ queryKey: ['seller-application-detail', selected], queryFn: () => api<Application>(`/admin/seller-applications/${selected}`), enabled: !!selected });
  const applications = query.data || [];
  const filtered = applications.filter(row => (!status || row.status === status) && `${row.name} ${row.email} ${row.business_name}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (sort === 'newest' ? -1 : 1) * (Date.parse(a.submitted_at) - Date.parse(b.submitted_at)));
  const pageCount = Math.max(1, Math.ceil(filtered.length / 7));
  const currentPage = Math.min(page, pageCount - 1);
  const rows = filtered.slice(currentPage * 7, currentPage * 7 + 7);
  const count = (value: string) => {
    const summaryCount = value ? summary.data?.[value as keyof Omit<SellerSummary, 'total'>] : summary.data?.total;
    if (summaryCount !== undefined) return summaryCount;
    if (query.data) return value ? applications.filter(row => row.status === value).length : applications.length;
    return summary.isError || query.isError ? 'Unavailable' : '—';
  };
  function chooseStatus(value: string) { setStatus(value); setPage(0); }
  function exportSellers() {
    const cell = (value: string) => '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : '') + value.replace(/"/g, '""') + '"';
    const csv = [['Seller', 'Email', 'Business Name', 'Location', 'Date Applied', 'Status'], ...filtered.map(row => [row.name, row.email, row.business_name, row.address || '', row.submitted_at, row.status])].map(row => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = 'sellers.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function review(decision: 'approved' | 'rejected') {
    if (decision === 'rejected' && !reason.trim()) {setError('Enter a reason before rejecting this application.');return;}
    setBusy(true); setError('');
    try {
      await api(`/admin/seller-applications/${selected}/review`, { method: 'POST', body: JSON.stringify({ decision, reason: reason.trim() }) });
      await Promise.all([client.invalidateQueries({ queryKey: ['seller-applications'] }), client.invalidateQueries({ queryKey: ['seller-application-summary'] }), client.invalidateQueries({ queryKey: ['admin-overview'] }), client.invalidateQueries({ queryKey: ['admin-notifications'] }), detail.refetch()]);
      setSelected(null); setReason('');
    } catch (exc) { setError(exc instanceof Error ? exc.message : 'Review failed.'); }
    finally { setBusy(false); }
  }
  return <div className="sellers-page"><header className="dashboard-topbar"><div className="dashboard-greeting"><button className="icon-button dashboard-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={22} /></button><span className="greeting-copy"><strong>Seller</strong></span></div><div className="dashboard-topbar-actions"><AdminNotifications /></div></header>
    <header className="page-heading"><div><h1>Sellers</h1><p>Review applications and manage seller accounts</p></div><button className="secondary-button" disabled={!query.data || query.isError} onClick={exportSellers}><Download size={16} />Export</button></header>
    <div className="reports-content seller-metrics"><section className="metrics report-metrics" aria-label="Seller summary">{[
      { label: 'Total Sellers', Icon: Users, tone: 'total', value: '', caption: 'All sellers' },
      { label: 'Pending Sellers', Icon: UserPlus, tone: 'pending', value: 'pending', caption: 'Awaiting review' },
      { label: 'Approved Sellers', Icon: CircleCheck, tone: 'approved', value: 'approved', caption: 'Active accounts' },
      { label: 'Rejected Sellers', Icon: ShieldBan, tone: 'rejected', value: 'rejected', caption: 'Applications declined' }
    ].map(({ label, Icon, value, caption }, index) => <button type="button" className="metric-card metric-card-button report-metric-card" key={label} onClick={() => chooseStatus(value)}><span className={`dashboard-metric-icon metric-tone-${index}`}><Icon size={25} /></span><span className="metric-label">{label}</span><strong className={`metric-value ${(summary.isError && !query.data) ? 'seller-count-unavailable' : ''}`}><MetricValue value={count(value)} loading={summary.isPending && !query.data} /></strong><span className="metric-change">{caption}</span></button>)}</section></div>
    <section className="panel records-panel"><h2 className="seller-panel-title">Seller Management</h2>
      <div className="seller-tabs" aria-label="Filter sellers">{[['', 'All Sellers'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']].map(([value, label]) => <button key={value} aria-pressed={status === value} className={status === value ? 'active' : ''} onClick={() => chooseStatus(value)}>{label} ({count(value)})</button>)}</div>
      <div className="records-toolbar"><label className="search-field"><Search size={17} /><input aria-label="Search by seller or business name" placeholder="Search by seller or business name..." value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} /></label><select aria-label="Application status" value={status} onChange={e => chooseStatus(e.target.value)}><option value="">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select><select aria-label="Sort sellers" value={sort} onChange={e => { setSort(e.target.value); setPage(0); }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></div>
      {query.isPending ? <p className="loading-text">Loading sellers...</p> : query.isError ? <p role="alert" className="field-error">Could not load sellers. <button onClick={() => void query.refetch()}>Retry</button></p> : <div className="table-scroll"><table className="records-table"><thead><tr><th scope="col"><strong>Photo</strong></th><th scope="col"><strong>Seller</strong></th><th><strong>Business Name</strong></th><th><strong>Location</strong></th><th><strong>Date Applied</strong></th><th><strong>Status</strong></th><th><strong>Action</strong></th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td className="seller-photo-cell"><ProfileAvatar photo={row.photo} name={row.name} className="seller-initials" eager /></td><td><div className="seller-identity"><strong>{row.name}</strong></div></td><td>{row.business_name}</td><td>{row.address || 'Not provided'}</td><td>{new Date(row.submitted_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</td><td><span className={`status-pill ${row.status === 'approved' ? 'positive' : row.status === 'pending' ? 'warning' : 'negative'}`}>{row.status}</span></td><td><button className={`seller-row-action ${row.status === 'pending' ? 'review' : ''}`} aria-label={`${row.status === 'pending' ? 'Review' : 'View'} ${row.business_name}`} onClick={() => { setSelected(row.id); setReason(''); setError(''); }}>{row.status === 'pending' ? 'Review' : 'View'}</button></td></tr>)}</tbody></table>{rows.length === 0 && <p className="empty-state">No matching sellers.</p>}</div>}
      {query.data && !query.isError && <div className="records-footer"><span>Showing {filtered.length ? currentPage * 7 + 1 : 0}?{Math.min((currentPage + 1) * 7, filtered.length)} of {filtered.length} sellers</span><div className="seller-pagination"><button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>{Array.from(new Set([0, currentPage - 1, currentPage, currentPage + 1, pageCount - 1].filter(value => value >= 0 && value < pageCount))).sort((a, b) => a - b).map((value, index, pages) => <span key={value}>{index > 0 && value - pages[index - 1] > 1 && <span className="seller-page-gap">?</span>}<button aria-label={`Page ${value + 1}`} aria-current={currentPage === value ? 'page' : undefined} onClick={() => setPage(value)}>{value + 1}</button></span>)}<button disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)}>Next</button></div></div>}
    </section>
    <aside className="seller-approval-note"><ShieldCheck size={25} /><div><strong>Seller approval required</strong><p>Review business details before approving access to the seller dashboard.</p></div></aside>
    {selected && <Modal className="seller-review-dialog" title="Review seller application" onClose={() => !busy && setSelected(null)}>{detail.isPending ? <p>Loading details...</p> : detail.isError ? <p role="alert">Could not load application details.</p> : detail.data && <><dl className="details-list">{Object.entries({ Seller: detail.data.name, Email: detail.data.email, Business: detail.data.business_name, Phone: detail.data.phone, Address: detail.data.address || 'Not provided', Description: detail.data.description || 'Not provided', Status: detail.data.status, 'Review reason': detail.data.review_reason || 'None' }).map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {detail.data.status === 'pending' && <><label className="review-reason">Review note (required for rejection)<textarea aria-label="Review note, required for rejection" aria-describedby="review-reason-help" maxLength={1000} value={reason} onChange={e => { setReason(e.target.value); setError(''); }} placeholder="Enter why this application is being rejected" /></label><p id="review-reason-help" className="review-reason-help">Enter a note above to enable rejection.</p><div className="modal-actions"><button type="button" className="primary-button" disabled={busy} onClick={() => void review('approved')}>Approve seller</button><button type="button" className="secondary-button" disabled={busy || !reason.trim()} aria-describedby="review-reason-help" onClick={() => void review('rejected')}>Reject application</button></div></>}
    {error && <p role="alert" className="field-error">{error}</p>}</>}</Modal>}
  </div>;
}
