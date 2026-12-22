import { ProfileAvatar } from './ProfileAvatar';
import { AdminNotifications } from './AdminNotifications';
import {useState,useEffect} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {Search, MessageCircle, RefreshCw} from 'lucide-react';
import {api} from '../api';
import './DisputeControls.css';

function State({q}:{q:any}) {return <>{q.isPending&&<p role="status">Loading...</p>}{q.isError&&<button className="secondary-button" onClick={()=>q.refetch()}>Could not load. Retry</button>}</>;}

export function PlatformSettings() {
 const cache=useQueryClient(),q=useQuery({queryKey:['platform-settings'],queryFn:()=>api('/admin/settings')});
 const [draft,setDraft]=useState<Record<string,boolean>>({});
 useEffect(()=>{if(q.data)setDraft(Object.fromEntries(['auction_creation_enabled','bidding_enabled','messaging_enabled','maintenance_mode'].map(k=>[k,q.data[k]])));},[q.data]);
 const save=useMutation({mutationFn:()=>api('/admin/settings',{method:'POST',body:JSON.stringify(draft)}),onSuccess:()=>cache.invalidateQueries({queryKey:['platform-settings']})});
 return <section className="panel settings-panel"><h2>Platform controls</h2><State q={q}/>{Object.keys(draft).map(k=><label key={k} style={{display:'block',padding:10}}><input type="checkbox" checked={draft[k]} onChange={e=>setDraft({...draft,[k]:e.target.checked})}/>{k.replaceAll('_',' ')}</label>)}<button className="primary-button" disabled={!q.data||save.isPending} onClick={()=>save.mutate()}>Save Platform Settings</button>{save.error&&<p role="alert">{save.error.message}</p>}{save.isSuccess&&<p>Saved.</p>}</section>;
}

export function FinancialReport() {
 const q=useQuery({queryKey:['financial-report'],queryFn:()=>api('/admin/reports'),refetchInterval:15000});
 return <section className="panel settings-panel"><h2>Sales and commission</h2><State q={q}/>{q.data&&<dl className="details-list">{Object.entries(q.data).map(([k,v])=><div key={k}><dt>{k.replaceAll('_',' ')}</dt><dd>{String(v)}</dd></div>)}</dl>}<p>Monime collects buyer payments, keeps the platform fee, and reports each seller wallet payout separately.</p></section>;
}

export { AuctionControls } from './AuctionControls';

export function AccountRestriction({id}:{id:string}) {
 const cache=useQueryClient(),[reason,setReason]=useState('');
 const mutation=useMutation({mutationFn:(blocked:boolean)=>api(`/admin/users/${encodeURIComponent(id)}/restriction`,{method:'POST',body:JSON.stringify({blocked,reason})}),onSuccess:()=>cache.invalidateQueries({queryKey:['admin-records']})});
 return <div><label>Restriction reason<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={1000}/></label><button className="secondary-button" disabled={mutation.isPending||!reason.trim()} onClick={()=>mutation.mutate(true)}>Restrict Account</button><button className="secondary-button" disabled={mutation.isPending||!reason.trim()} onClick={()=>mutation.mutate(false)}>Remove Restriction</button>{mutation.error&&<p role="alert">{mutation.error.message}</p>}{mutation.isSuccess&&<p>Restriction saved.</p>}</div>;
}

export function DisputeControls() {
 const cache=useQueryClient(),[offset,setOffset]=useState(0),q=useQuery({queryKey:['admin-disputes',offset],queryFn:()=>api(`/admin/disputes?limit=24&offset=${offset}`),refetchInterval:10000});
 const [resolution,setResolution]=useState<Record<string,string>>({});
 const mutation=useMutation({mutationFn:({id,status}:{id:string;status:string})=>api(`/admin/disputes/${id}/resolve`,{method:'POST',body:JSON.stringify({status,resolution:(resolution[id]||'').trim()})}),onSuccess:async()=>{
   await Promise.all(['admin-disputes','admin-dashboard-disputes','admin-dashboard-report'].map(key=>cache.invalidateQueries({queryKey:[key]})));
 }});
 return <section className="dispute-workspace" aria-label="Order disputes">
   <div className="dispute-intro"><span className="dispute-intro-icon"><MessageCircle size={22} aria-hidden="true" /></span><div><h3>Review buyer concerns</h3><p>Read both sides, then record a clear decision.</p></div><button className="secondary-button" disabled={q.isFetching} onClick={()=>void q.refetch()} aria-label="Refresh disputes"><RefreshCw size={16} aria-hidden="true"/>Refresh</button></div>
   <State q={q}/>
   {!q.isPending&&!q.isError&&q.data?.length===0&&<div className="dispute-empty"><MessageCircle size={32} aria-hidden="true"/><h3>No disputes.</h3><p>Buyer complaints will appear here when submitted.</p></div>}
   {q.data?.map((d:any)=><article key={d.id} className="dispute-case">
     <header className="dispute-case-header"><div><span className="dispute-eyebrow">BUYER DISPUTE</span><h3>Order #{d.order_id.slice(0,8).toUpperCase()}</h3></div><span className={`dispute-status dispute-status-${d.status}`}>{({open:'Open',responded:'Seller responded',resolved:'Resolved',rejected:'Rejected'} as Record<string,string>)[d.status]||d.status}</span></header>
     <dl className="dispute-metadata">
       <div><dt>Order ID</dt><dd>{d.order_id}</dd></div>
       <div><dt>Buyer ID</dt><dd>{d.customer_id}</dd></div>
       <div><dt>Seller ID</dt><dd>{d.seller_id}</dd></div>
     </dl>
     <div className="dispute-statements"><section className="dispute-statement"><h4>Buyer complaint</h4><p>{d.reason}</p></section><section className="dispute-statement dispute-response"><h4>Seller response</h4><p className={!d.response?'dispute-muted':undefined}>{d.response||'Awaiting response'}</p></section></div>
     {d.resolution&&<section className="dispute-decision"><h4>Resolution</h4><p>{d.resolution}</p></section>}
     {['open','responded'].includes(d.status)&&<div className="dispute-resolution">
       <label htmlFor={`resolution-${d.id}`}>Resolution explanation</label><p id={`resolution-help-${d.id}`}>Explain your decision for the buyer and seller. Minimum 5 characters.</p>
       <textarea id={`resolution-${d.id}`} aria-label={`Resolution for order ${d.order_id}`} aria-describedby={`resolution-help-${d.id}`} placeholder="Describe the outcome and any agreed next steps…" rows={4} maxLength={4000} value={resolution[d.id]||''} onChange={e=>setResolution({...resolution,[d.id]:e.target.value})}/>
       <div className="dispute-resolution-footer"><span>{(resolution[d.id]||'').length.toLocaleString()} / 4,000</span><div className="dispute-actions">{['rejected','resolved'].map(status=><button key={status} className={status==='resolved'?'dispute-resolve':'dispute-reject'} disabled={mutation.isPending||(resolution[d.id]||'').trim().length<5} onClick={()=>{mutation.reset();mutation.mutate({id:d.id,status});}}>{status==='resolved'?'Resolve dispute':'Reject dispute'}</button>)}</div></div>
     </div>}
   </article>)}
   <div className="dispute-pagination"><span>Page {Math.floor(offset/24)+1}</span><div className="dispute-actions"><button className="secondary-button" disabled={!offset||q.isFetching} onClick={()=>setOffset(Math.max(0,offset-24))}>Previous</button><button className="secondary-button" disabled={!q.data||q.isError||(q.data?.length??0)<24||q.isFetching} onClick={()=>setOffset(offset+24)}>Next</button></div></div>
   {mutation.error&&<p className="dispute-feedback dispute-error" role="alert">{mutation.error.message}</p>}{mutation.isSuccess&&<p className="dispute-feedback" role="status">Dispute decision saved.</p>}
   <p className="dispute-footnote">Resolution records a decision. It does not collect money, issue refunds, cancel orders or alter stock.</p>
 </section>;
}

export function ConversationMonitor() {
 const [offset,setOffset]=useState(0),[id,setId]=useState(''),[search,setSearch]=useState(''),[messageOffset,setMessageOffset]=useState(0);
 const selectConversation=(nextId:string)=>{setId(nextId);setMessageOffset(0);};
 const q=useQuery({queryKey:['admin-conversations',offset,search],queryFn:()=>api(`/admin/conversations?limit=24&offset=${offset}&q=${encodeURIComponent(search.trim())}`),refetchInterval:10000});
 const conversationRows=Array.isArray(q.data)?q.data:[];
 const selected=conversationRows.find((c:any)=>c.id===id);
 const messages=useQuery({queryKey:['admin-messages',id,messageOffset],enabled:!!id,queryFn:()=>api(`/admin/conversations/${id}/messages?limit=50&offset=${messageOffset}`)});
 const messageRows=Array.isArray(messages.data)?messages.data:[];
 const conversations=conversationRows;
 return <><header className="orders-topbar"><div className="orders-topbar-title"><span>Conversations</span></div><div className="dashboard-topbar-actions"><AdminNotifications /></div></header><header className="page-heading"><div><h1>Conversations</h1><p>Review participants and their messages for support and moderation.</p></div><button className="secondary-button" onClick={()=>q.refetch()}><RefreshCw size={16}/>Refresh</button></header>
  <div className="conversation-layout"><section className="panel conversation-list-panel" aria-label="User conversations"><div className="records-toolbar"><label className="search-field"><Search size={17}/><input aria-label="Search conversations" value={search} maxLength={200} onChange={e=>{setSearch(e.target.value);setOffset(0);selectConversation('');}} placeholder="Search people, products, messages..."/></label></div>
   {q.isPending?<p className="loading-text" role="status">Loading conversations...</p>:q.isError?<div className="empty-state"><p>Could not load conversations.</p><button className="secondary-button" onClick={()=>q.refetch()}>Try again</button></div>:conversations.length===0?<div className="empty-state"><MessageCircle size={30}/><h2>{search?'No matching conversations':'No conversations yet'}</h2><p>{search?'Try another name or search term.':'Customer and seller conversations will appear here.'}</p></div>:<div className="conversation-list">{conversations.map((c:any)=><button key={c.id} className={`conversation-item ${id===c.id?'selected':''}`} aria-pressed={id===c.id} onClick={()=>selectConversation(c.id)}><span className="conversation-item-top"><strong>{c.customer_name&&c.seller_name?`${c.customer_name} · ${c.seller_name}`:c.subject||'Conversation'}</strong><time>{c.last_message_at?new Date(c.last_message_at).toLocaleDateString():''}</time></span>{(c.customer_name||c.seller_name||c.customer_photo||c.seller_photo)&&<span className="conversation-participants">{(c.customer_name||c.customer_photo)&&<Participant name={c.customer_name||'Participant'} photo={c.customer_photo||''}/ >}{(c.seller_name||c.seller_photo)&&<Participant name={c.seller_name||'Participant'} photo={c.seller_photo||''}/>}</span>}<span className="conversation-subject">{c.subject||'Conversation'}</span><span className="conversation-preview">{c.last_message||'No messages yet'}</span></button>)}</div>}
   <div className="records-footer conversation-pagination"><span>{conversations.length} shown</span><button disabled={!offset} onClick={()=>{setOffset(Math.max(0,offset-24));selectConversation('');}}>Previous</button><button disabled={conversationRows.length<24} onClick={()=>{setOffset(offset+24);selectConversation('');}}>Next</button></div>
  </section><section className="panel conversation-detail-panel" aria-label="Conversation message history">{!selected?<div className="empty-state conversation-placeholder"><MessageCircle size={32}/><h2>Select a conversation</h2><p>Its message history will appear here.</p></div>:<><header className="conversation-header"><div><p className="eyebrow">{selected.order_id?'ORDER':'PRODUCT'} CONVERSATION</p><h2>{selected.subject||'Conversation'}</h2><div className="conversation-header-participants"><Participant name={selected.customer_name||'Unknown participant'} photo={selected.customer_photo||''}/><Participant name={selected.seller_name||'Unknown participant'} photo={selected.seller_photo||''}/></div></div><button className="icon-button" aria-label="Refresh messages" onClick={()=>messages.refetch()}><RefreshCw size={17}/></button></header><div className="message-history">{messages.isPending?<p className="loading-text" role="status">Loading messages...</p>:messages.isError?<div className="empty-state"><p>Could not load messages.</p><button className="secondary-button" onClick={()=>messages.refetch()}>Try again</button></div>:!messageRows.length?<div className="empty-state"><p>No messages in this conversation.</p></div>:[...messageRows].reverse().map((m:any)=><article key={m.id} className={`admin-message ${m.sender_id===selected.customer_id?'customer-message':'seller-message'}`}><div className="admin-message-meta"><strong>{m.sender_id===selected.customer_id?selected.customer_name||'Unknown participant':selected.seller_name||'Unknown participant'}</strong><time>{new Date(m.created_at).toLocaleString()}</time></div><p>{m.body}</p></article>)}</div><div className="records-footer conversation-pagination"><button disabled={messages.isPending || messages.isError || messageRows.length<50} onClick={()=>setMessageOffset(messageOffset+50)}>Older messages</button><span>Messages {messageRows.length ? messageOffset+1 : 0}?{messageOffset+messageRows.length}</span><button disabled={messages.isPending || !messageOffset} onClick={()=>setMessageOffset(Math.max(0,messageOffset-50))}>Newer messages</button></div><p className="conversation-audit-note">Message access is recorded for audit. Phone-like contact numbers are redacted.</p></>}</section></div>
 </>;
}

function Participant({name,photo}:{name:string;photo:string}) {
 return <span className="conversation-participant"><ProfileAvatar photo={photo} name={name} className="conversation-avatar" /><span className="conversation-participant-copy"><strong>{name}</strong></span></span>;
}
