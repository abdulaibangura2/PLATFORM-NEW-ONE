import { MetricValue } from './MetricValue';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Gavel, Radio, CalendarDays, CircleCheck, CircleX, Search } from 'lucide-react';
import { api } from '../api';

import { AdminNotifications } from './AdminNotifications';
import { Modal } from './Modal';

type Auction = { id:string; seller_id:string; name:string; image:string; starting_price:string; current_bid:string; bid_count:number; starts_at:string; ends_at:string; status:string; server_time:string; is_scheduled:boolean; can_bid:boolean };
export async function getAuctions(signal: AbortSignal) {
  const rows = new Map<string, Auction>();
  for (let offset = 0; ; offset += 100) {
    const page = await api<{items:Auction[]}>(`/admin/auctions?limit=100&offset=${offset}`, { signal });
    page.items.forEach(item => rows.set(item.id, item));
    if (page.items.length < 100) return [...rows.values()];
  }
}
function displayStatus(a: Auction) {
  if (a.status === 'cancelled') return 'Cancelled';
  if (a.status === 'closed') return 'Ended';
  if (a.status === 'hidden') return 'Hidden';
  if (a.status === 'published' && a.is_scheduled) return 'Scheduled';
  if (a.status === 'published' && a.can_bid) return 'Live';
  const now = Date.parse(a.server_time);
  if (a.status === 'published' && Date.parse(a.ends_at) <= now) return 'Ended';
  if (a.status === 'published') return Date.parse(a.starts_at) > now ? 'Scheduled' : 'Live';
  return a.status;
}
const cards = [ ['Total Auctions', Gavel], ['Live Auctions', Radio], ['Scheduled Auctions', CalendarDays], ['Ended Auctions', CircleCheck], ['Cancelled Auctions', CircleX] ] as const;
const price = (value:string) => `NLE ${Number(value).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2})}`;

export function AuctionControls() {
  const cache = useQueryClient();
  const [search,setSearch] = useState(''), [status,setStatus] = useState(''), [sort,setSort] = useState('soonest'), [page,setPage] = useState(0), [selected,setSelected] = useState<string|null>(null);
  const q = useQuery({ queryKey:['admin-auctions','all'], queryFn:({signal})=>getAuctions(signal), refetchInterval:10000, staleTime:10000, gcTime:30 * 60 * 1000 });
  const mutation = useMutation({ mutationFn:({id,status}:{id:string;status:string})=>api(`/admin/auctions/${id}/status`, {method:'POST',body:JSON.stringify({status})}), onSuccess:()=>cache.invalidateQueries({queryKey:['admin-auctions']}) });
  const [confirmDelete,setConfirmDelete] = useState(false);
  const deletion = useMutation({mutationFn:(id:string)=>api(`/admin/auctions/${id}`,{method:'DELETE'}),onSuccess:async()=>{setSelected(null);setConfirmDelete(false);await cache.invalidateQueries({queryKey:['admin-auctions']});}});
  const rows = (q.data || []).filter(a => (!status || displayStatus(a) === status) && `${a.name} ${a.seller_id}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>(Date.parse(a.ends_at)-Date.parse(b.ends_at))*(sort==='soonest'?1:-1));
  const currentPage = Math.min(page, Math.max(0,Math.ceil(rows.length/24)-1));
  const detail = q.data?.find(a=>a.id===selected);
  return <div className="auctions-page products-page">
    <header className="products-topbar"><div className="dashboard-greeting"><span>Auctions</span></div><div className="dashboard-topbar-actions"><AdminNotifications/></div></header>
    <header className="page-heading"><div><h1>Auctions Management</h1><p>Monitor bidding activity and auction results.</p></div></header>
    <div className="reports-content auction-metrics"><section className="metrics report-metrics" aria-label="Auction summary">{cards.map(([label,Icon],index)=><button type="button" className="metric-card metric-card-button report-metric-card" key={label} aria-pressed={status === (index === 0 ? '' : label.replace(' Auctions',''))} onClick={()=>{setStatus(index === 0 ? '' : label.replace(' Auctions',''));setSearch('');setPage(0);}}><span className={`dashboard-metric-icon metric-tone-${index % 4}`}><Icon size={25}/></span><span className="metric-label">{label}</span><strong className="metric-value"><MetricValue loading={q.isPending} value={!q.data?'—':index===0?q.data.length:q.data.filter(a=>displayStatus(a)===label.replace(' Auctions','')).length} /></strong><span className="metric-change">{!q.data ? q.isError ? 'Unavailable' : 'Loading...' : index === 0 ? 'All auctions' : 'View auctions'}</span></button>)}</section></div>
    <section className="panel records-panel"><div className="records-toolbar"><h2>All Auctions</h2><label className="search-field"><Search size={18}/><input aria-label="Search auctions or seller IDs" placeholder="Search auctions or seller IDs" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label><select aria-label="Auction status" value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}><option value="">All statuses</option>{['Live','Scheduled','Ended','Cancelled','Hidden'].map(s=><option key={s}>{s}</option>)}</select><select aria-label="Sort by closing date" value={sort} onChange={e=>{setSort(e.target.value);setPage(0);}}><option value="soonest">Closing soonest</option><option value="latest">Closing latest</option></select><button className="secondary-button" disabled={q.isFetching} onClick={()=>q.refetch()}>Refresh</button></div>
    {q.isPending?<p className="loading-text" role="status">Loading auctions...</p>:q.isError?<div className="empty-state" role="alert"><p>Could not load auctions.</p><button className="secondary-button" onClick={()=>q.refetch()}>Retry</button></div>:<><div className="table-scroll"><table className="records-table"><thead><tr><th>Product / Seller</th><th>Starting Price</th><th>Highest Bid</th><th>Bids</th><th>Ends At</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.slice(currentPage*24,(currentPage+1)*24).map(a=><tr key={a.id}><td><div className="product-name-cell">{a.image?<img className="product-thumbnail" src={a.image} alt=""/>:<span className="product-thumbnail product-placeholder"><Gavel size={24}/></span>}<div><strong>{a.name}</strong><small className="auction-seller">Seller ID: {a.seller_id}</small></div></div></td><td>{price(a.starting_price)}</td><td>{a.bid_count>0?price(a.current_bid):'—'}</td><td>{a.bid_count}</td><td><time dateTime={a.ends_at}>{new Date(a.ends_at).toLocaleString()}</time></td><td><span className={`status-pill ${displayStatus(a)==='Live'?'positive':'neutral'}`}>{displayStatus(a)}</span></td><td><button className="auction-details-button" onClick={()=>{mutation.reset();deletion.reset();setConfirmDelete(false);setSelected(a.id);}}>View details</button></td></tr>)}</tbody></table></div>{!rows.length&&<p className="empty-state">No auctions match these filters.</p>}<div className="auction-pagination"><span>{rows.length} matching auctions</span><button className="secondary-button" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage+1}</span><button className="secondary-button" disabled={(currentPage+1)*24>=rows.length} onClick={()=>setPage(currentPage+1)}>Next</button></div></>}
    </section>
    {detail&&<Modal className="auction-details-dialog" title={detail.name} onClose={()=>{if(!mutation.isPending&&!deletion.isPending)setSelected(null);}}><dl className="details-list"><div><dt>Seller ID</dt><dd>{detail.seller_id}</dd></div><div><dt>Status</dt><dd>{displayStatus(detail)}</dd></div><div><dt>Starting price</dt><dd>{price(detail.starting_price)}</dd></div><div><dt>Highest bid</dt><dd>{detail.bid_count?price(detail.current_bid):'No bids yet'}</dd></div><div><dt>Bids</dt><dd>{detail.bid_count}</dd></div><div><dt>Starts</dt><dd>{new Date(detail.starts_at).toLocaleString()}</dd></div><div><dt>Ends</dt><dd>{new Date(detail.ends_at).toLocaleString()}</dd></div></dl>{displayStatus(detail)!=='Ended'&&['published','hidden'].includes(detail.status)&&<div className="modal-actions auction-moderation">{['published','hidden','cancelled'].map(next=><button className="secondary-button" key={next} disabled={mutation.isPending||detail.status===next} onClick={()=>mutation.mutate({id:detail.id,status:next})}>{next==='published'?'Publish':next==='hidden'?'Hide':'Cancel auction'}</button>)}</div>}{displayStatus(detail)==='Ended'&&<div className="modal-actions">{confirmDelete?<><p>Delete this ended auction from auction lists? Bid history, winner access, and linked orders will be preserved.</p><button className="secondary-button" disabled={deletion.isPending} onClick={()=>setConfirmDelete(false)}>Keep auction</button><button className="secondary-button" disabled={deletion.isPending} onClick={()=>deletion.mutate(detail.id)}>{deletion.isPending?'Deleting...':'Confirm delete'}</button></>:<button className="secondary-button" onClick={()=>setConfirmDelete(true)}>Delete ended auction</button>}</div>}{deletion.error&&<p role="alert">{deletion.error.message}</p>}{mutation.error&&<p role="alert">{mutation.error.message}</p>}</Modal>}
  </div>;
}
