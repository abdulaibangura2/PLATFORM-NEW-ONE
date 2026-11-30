import { MetricValue } from '../components/MetricValue';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { Package, ShoppingCart, Search } from 'lucide-react';
import { AdminNotifications } from '../components/AdminNotifications';

import { Modal } from '../components/Modal';

export function Products() {
 const [search,setSearch]=useState(''),[status,setStatus]=useState(''),[offset,setOffset]=useState(0);
 const [selected,setSelected]=useState<any>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const cache=useQueryClient();

 const totals=useQuery({queryKey:['admin-products','summary'],queryFn:async()=>{
  const [all,active]=await Promise.all([api('/admin/products?limit=1&offset=0'),api('/admin/products?limit=1&offset=0&status=published')]);
  return {total:all.total,active:active.total};
 },staleTime:30000,gcTime:30*60*1000,refetchInterval:30000});
 function refresh() { void query.refetch(); void totals.refetch(); }
 const query=useQuery({queryKey:['admin-products',search,status,offset],queryFn:()=>api(`/admin/products?limit=24&offset=${offset}&q=${encodeURIComponent(search)}${status?`&status=${status}`:''}`),staleTime:30000,gcTime:30*60*1000});
 async function moderate(product: any, next: string) {
  setBusy(true);setError('');setMessage('');
  try {await api(`/admin/products/${product.id}`,{method:'PATCH',body:JSON.stringify({status:next})});setSelected(null);setMessage(`Product ${next}.`);await cache.invalidateQueries({queryKey:['admin-products']});}
  catch(e){setError(e instanceof Error?e.message:'Could not update product.');}finally{setBusy(false);}
 }
 return <div className="products-page"><header className="products-topbar"><div className="dashboard-greeting"><span>Products</span></div><div className="dashboard-topbar-actions"><AdminNotifications/></div></header>
 <header className="page-heading"><div><h1>Products Management</h1><p>Monitor fixed-price listings and auction products.</p></div></header>
 <section className="product-summary-grid" aria-label="Product summary" aria-busy={totals.isPending}>{[{label:'Total Products',value:totals.data?.total,Icon:Package,status:''},{label:'Active Products',value:totals.data?.active,Icon:ShoppingCart,status:'published'}].map(({label,value,Icon, status:targetStatus})=><button type="button" className={`product-summary-card ${status===targetStatus?'is-selected':''}`} key={label} aria-pressed={status===targetStatus} onClick={()=>{setStatus(targetStatus);setOffset(0);document.getElementById('products-list')?.scrollIntoView({behavior:'smooth',block:'start'});}}><span className="product-summary-icon"><Icon size={22}/></span><span className="product-summary-copy"><strong>{label}</strong><b><MetricValue loading={totals.isPending} value={value?.toLocaleString('en-US') ?? 'Unavailable'} /></b><small>{label==='Active Products'?'Published listings':'All stored listings'}</small></span></button>)}</section>
 <section id="products-list" className="panel records-panel"><div className="records-toolbar"><h2>{status==='published'?'Active Products':'All Products'}</h2><label className="search-field"><Search size={18}/><input aria-label="Search products" placeholder="Search products..." value={search} onChange={e=>{setSearch(e.target.value);setOffset(0);}} /></label><select aria-label="Product visibility" value={status} onChange={e=>{setStatus(e.target.value);setOffset(0);}}><option value="">All statuses</option>{['published','hidden','archived'].map(s=><option key={s}>{s}</option>)}</select><button className="secondary-button" disabled={query.isFetching||totals.isFetching} onClick={refresh}>Refresh</button></div>
 {message && <p role="status" className="records-footer">{message}</p>}{error && <p role="alert" className="records-footer">{error}</p>}
 {query.isPending?<p className="loading-text">Loading products…</p>:query.isError?<div className="empty-state"><p>{query.error.message}</p><button onClick={()=>query.refetch()}>Retry</button></div>:<>
 <div className="table-scroll"><table className="records-table"><thead><tr><th>Product</th><th>Seller</th><th>Price (NLE)</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead><tbody>{query.data.items.map((p:any)=><tr key={p.id}><td><div className="product-name-cell">{p.images?.[0] ? <img src={p.images[0]} alt="" className="product-thumbnail"/> : <span className="product-thumbnail product-placeholder"><Package size={24}/></span>}<div><button className="table-link" onClick={()=>{setError('');setSelected(p);}}>{p.name}</button><div>{p.category} ? {p.listing_type}</div></div></div></td><td>{p.seller_name}<div>{p.seller_email}</div><div>{p.seller_business}</div></td><td>{p.price}</td><td>{p.stock}</td><td><span className={`status-pill product-status ${p.status === 'published' ? 'positive' : 'neutral'}`}>{p.status}</span></td><td><button className="secondary-button" onClick={()=>{setError('');setSelected(p);}}>Manage</button></td></tr>)}</tbody></table></div>
 {!query.data.items.length && <p className="empty-state">No products match these filters.</p>}
 <div className="records-footer">{query.data.total} products <button className="text-button" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-24))}>Previous</button><button className="text-button" disabled={offset+24>=query.data.total} onClick={()=>setOffset(offset+24)}>Next</button></div></>}
 </section>{selected && <Modal className="product-details-dialog" title={selected.name} onClose={()=>{if(!busy)setSelected(null);}}><div>{selected.images.map((url:string,i:number)=><img key={i} src={url} alt={`${selected.name} ${i+1}`} style={{width:100,height:100,objectFit:'cover',margin:4}} />)}</div><dl className="details-list">{[['Seller',selected.seller_name],['Email',selected.seller_email],['Business',selected.seller_business],['Location',selected.location],['Condition',selected.condition],['Price (NLE)',selected.price],['Stock',selected.stock],['Status',selected.status],['Type',selected.listing_type]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p className="muted-note">{selected.description}</p>{error && <p role="alert">{error}</p>}<div className="modal-actions">{['published','hidden','archived'].map(s=><button key={s} className="secondary-button" disabled={busy||selected.status===s} onClick={()=>moderate(selected,s)}>{s==='published'?'Publish':s==='hidden'?'Hide':'Archive'}</button>)}</div></Modal>}</div>;
}
