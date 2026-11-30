import { ProfileAvatar } from './ProfileAvatar';
import { AdminNotifications } from './AdminNotifications';
import {useState,useEffect} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {Search, MessageCircle, RefreshCw} from 'lucide-react';
import {api} from '../api';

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
 return <section className="panel settings-panel"><h2>Sales and commission</h2><State q={q}/>{q.data&&<dl className="details-list">{Object.entries(q.data).map(([k,v])=><div key={k}><dt>{k.replaceAll('_',' ')}</dt><dd>{String(v)}</dd></div>)}</dl>}<p>Payments are simulated for demonstration. No real funds are collected or transferred.</p></section>;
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
 const mutation=useMutation({mutationFn:({id,status}:{id:string;status:string})=>api(`/admin/disputes/${id}/resolve`,{method:'POST',body:JSON.stringify({status,resolution:resolution[id]||''})}),onSuccess:()=>cache.invalidateQueries({queryKey:['admin-disputes']})});
 return <section className="panel settings-panel"><h2>Order disputes</h2><State q={q}/>{q.data?.length===0&&<p>No disputes.</p>}{q.data?.map((d:any)=><div key={d.id} style={{padding:18,borderBottom:'1px solid #eee'}}><p>Order {d.order_id} | {d.status}</p><p>{d.reason}</p><p>Seller response: {d.response||'Awaiting response'}</p><p>{d.resolution}</p>{['open','responded'].includes(d.status)&&<><label>Resolution<textarea value={resolution[d.id]||''} onChange={e=>setResolution({...resolution,[d.id]:e.target.value})}/></label>{['resolved','rejected'].map(status=><button key={status} className="secondary-button" disabled={mutation.isPending} onClick={()=>mutation.mutate({id:d.id,status})}>{status}</button>)}</>}</div>)}<button disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-24))}>Previous</button><button disabled={(q.data?.length??0)<24} onClick={()=>setOffset(offset+24)}>Next</button>{mutation.error&&<p role="alert">{mutation.error.message}</p>}<p>Resolution records a decision. It does not collect money, issue refunds, cancel orders or alter stock. Use the explicit order cancellation control when appropriate.</p></section>;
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
