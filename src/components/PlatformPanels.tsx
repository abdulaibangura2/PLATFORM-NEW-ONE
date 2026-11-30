import React, {useState,useEffect} from 'react';
import {View,Text,TextInput,Pressable,Switch} from 'react-native';
import {useQuery,useMutation,useQueryClient,useInfiniteQuery} from '@tanstack/react-query';
import {cloudRequest} from '../api/cloud';
import {submissionKey} from '../api/commerce';
import {useAppStore} from '../store/useAppStore';
import {useSellerStore} from '../store/useSellerStore';
import {ui} from './Commerce';
import {GradientButton} from './GradientButton';

function Status({query}:{query:any}) {
 return <>{query.isPending&&<Text style={ui.muted}>Loading...</Text>}{query.isError&&<Pressable onPress={()=>query.refetch()}><Text style={ui.muted}>Could not load. Tap to retry.</Text></Pressable>}</>;
}
const input={borderWidth:1,borderColor:'#d5dfd9',borderRadius:8,padding:12,color:'#17291e',marginVertical:6};

export function ProfileDetails() {
 const q=useQuery({queryKey:['my-profile'],queryFn:()=>cloudRequest('/me')});
 const [draft,setDraft]=useState<{name:string;phone:string}|null>(null);
 const save=useMutation({mutationFn:()=>cloudRequest('/me',draft||{name:q.data.name,phone:q.data.phone||''},undefined,'PATCH'),onSuccess:r=>{useAppStore.setState({name:r.name});q.refetch();}});
 const value=draft||{name:q.data?.name||'',phone:q.data?.phone||''};
 return <View style={{gap:10}}><Status query={q}/>{q.data&&<><Text style={ui.title}>Profile</Text><Text style={ui.muted}>{q.data.email}</Text><TextInput accessibilityLabel="Full name" placeholder="Full name" style={input} value={value.name} onChangeText={name=>setDraft({...value,name})}/><TextInput accessibilityLabel="Account phone" placeholder="Account phone (+232...)" style={input} value={value.phone} onChangeText={phone=>setDraft({...value,phone})}/><GradientButton title="Save Profile" loading={save.isPending} onPress={()=>save.mutate()}/></>}{save.isSuccess&&<Text style={ui.muted}>Profile saved.</Text>}{save.error&&<Text style={ui.muted}>{save.error.message}</Text>}</View>;
}

export function SavedItems() {
 const cache=useQueryClient();
 const q=useInfiniteQuery({queryKey:['saved-products'],refetchOnMount:'always',initialPageParam:0,queryFn:({pageParam})=>cloudRequest(`/me/saved-products?limit=24&offset=${pageParam}`),getNextPageParam:(page,pages)=>page.length===24?pages.length*24:undefined,staleTime:30_000});
 const remove=useMutation({mutationFn:(id:string)=>cloudRequest(`/me/saved-products/${id}`,{saved:false}),onSuccess:(_,id)=>{useAppStore.setState(s=>({favorites:s.favorites.filter(p=>p!==id)}));cache.invalidateQueries({queryKey:['saved-products']});}});
 const rows=q.data?.pages.flat()||[];
 return <View style={{gap:12}}><Status query={q}/>{!q.isPending&&!rows.length&&<Text style={ui.empty}>No saved items.</Text>}{rows.map((p:any)=><View key={p.product_id}><Pressable disabled={!p.available} onPress={()=>{useAppStore.getState().setProfileSection(null);useAppStore.getState().openProduct(p.product_id);}}><Text style={ui.title}>{p.name}</Text>{p.price&&<Text style={ui.muted}>NLE {p.price}</Text>}</Pressable><Pressable onPress={()=>remove.mutate(p.product_id)}><Text style={ui.muted}>Remove saved item</Text></Pressable></View>)}{q.hasNextPage&&<GradientButton title="More Saved Items" onPress={()=>void q.fetchNextPage()}/>}{remove.error&&<Text style={ui.muted}>{remove.error.message}</Text>}</View>;
}

export function AddressBook() {
 const cache=useQueryClient(),query=useQuery({queryKey:['addresses'],queryFn:()=>cloudRequest('/me/addresses')});
 const [draft,setDraft]=useState({id:'',label:'Home',name:useAppStore.getState().name,address:'',area:'',phone:'',is_default:true});
 const save=useMutation({mutationFn:()=>cloudRequest(draft.id?`/me/addresses/${draft.id}`:'/me/addresses',Object.fromEntries(Object.entries(draft).filter(([k])=>k!=='id')),undefined,draft.id?'PATCH':undefined),onSuccess:()=>{cache.invalidateQueries({queryKey:['addresses']});useAppStore.getState().setDelivery({name:draft.name,address:draft.address,phone:draft.phone});}});
 const archive=useMutation({mutationFn:(id:string)=>cloudRequest(`/me/addresses/${id}/archive`,{}),onSuccess:()=>cache.invalidateQueries({queryKey:['addresses']})});
 return <View style={{gap:8}}><Status query={query}/>{query.data?.map((a:any)=><View key={a.id}><Pressable onPress={()=>setDraft({id:a.id,label:a.label,name:a.name,address:a.address,area:a.area,phone:a.phone,is_default:a.is_default})}><Text style={ui.title}>{a.label}{a.is_default?' (default)':''}</Text><Text style={ui.muted}>{a.name} | {a.address}, {a.area}</Text></Pressable><Pressable onPress={()=>archive.mutate(a.id)}><Text style={ui.muted}>Remove address</Text></Pressable></View>)}{query.data?.length===0&&<Text style={ui.muted}>No saved addresses.</Text>}{(['label','name','address','area','phone'] as const).map(key=><TextInput key={key} accessibilityLabel={key} placeholder={key} style={input} value={draft[key]} onChangeText={v=>setDraft({...draft,[key]:v})}/>)}<View style={ui.row}><Text style={ui.muted}>Default address</Text><Switch value={draft.is_default} onValueChange={v=>setDraft({...draft,is_default:v})}/></View><GradientButton title="Save Address" loading={save.isPending} onPress={()=>save.mutate()}/><Pressable onPress={()=>setDraft({...draft,id:'',address:'',area:''})}><Text style={ui.muted}>Add another address</Text></Pressable>{save.isSuccess&&<Text style={ui.muted}>Address saved.</Text>}{(save.error||archive.error)&&<Text style={ui.muted}>{(save.error||archive.error)?.message}</Text>}</View>;
}

export function PreferencesPanel() {
 const cache=useQueryClient(),query=useQuery({queryKey:['preferences'],queryFn:()=>cloudRequest('/me/preferences')});
 const save=useMutation({mutationFn:(values:any)=>cloudRequest('/me/preferences',values),onSuccess:r=>{useAppStore.setState({paymentMethod:r.payment_preference});useSellerStore.setState({showReadNotices:r.show_read_notifications});cache.invalidateQueries({queryKey:['preferences']});}});
 return <View style={{gap:12}}><Status query={query}/>{query.data&&<><Text style={ui.muted}>Display time zone</Text>{['Atlantic/Reykjavik','Africa/Freetown','Europe/London'].map(t=><Pressable key={t} onPress={()=>save.mutate({...query.data,time_zone:t})}><Text style={ui.muted}>{query.data.time_zone===t?'● ':'○ '}{t}</Text></Pressable>)}<View style={ui.row}><Text style={ui.muted}>Show read notifications</Text><Switch value={query.data.show_read_notifications} onValueChange={v=>save.mutate({...query.data,show_read_notifications:v})}/></View><Text style={ui.muted}>Payment preference (no payment is collected)</Text>{['mobile','card','bank'].map(p=><Pressable key={p} onPress={()=>save.mutate({...query.data,payment_preference:p})}><Text style={ui.muted}>{query.data.payment_preference===p?'● ':'○ '}{p}</Text></Pressable>)}</>}{save.error&&<Text style={ui.muted}>{save.error.message}</Text>}</View>;
}

export function BidActivity() {
 const query=useInfiniteQuery({queryKey:['my-bids'],initialPageParam:0,queryFn:({pageParam})=>cloudRequest(`/me/bids?limit=24&offset=${pageParam}`),getNextPageParam:(p,pages)=>p.length===24?pages.length*24:undefined,staleTime:30_000});
 const rows=query.data?.pages.flat()||[];
 return <View style={{gap:12}}><Status query={query}/>{rows.length===0&&<Text style={ui.empty}>No bids yet.</Text>}{rows.map((b:any)=><Pressable key={b.id} onPress={()=>{useAppStore.setState({selectedAuctionId:b.auction_id});useAppStore.getState().setProfileSection(null);useAppStore.getState().navigate('auction');}}><Text style={ui.title}>{b.name} | NLE {b.amount}</Text><Text style={ui.muted}>{b.status}{b.is_winner?' | You won':''}</Text></Pressable>)}{query.hasNextPage&&<GradientButton title="More Bids" onPress={()=>void query.fetchNextPage()}/>}</View>;
}

export function Inbox({conversationId='',productId='',orderId='',sellerId='',recipientName=''}:{conversationId?:string;productId?:string;orderId?:string;sellerId?:string;recipientName?:string}) {
 const email=useAppStore(s=>s.email),cache=useQueryClient();
 const [selected,setSelected]=useState(conversationId),[body,setBody]=useState(''),[key,setKey]=useState(submissionKey),[sent,setSent]=useState(false);
 useEffect(()=>{setSelected(conversationId);setBody('');setSent(false);},[conversationId,email]);
 const list=useInfiniteQuery({queryKey:['conversations',email],initialPageParam:0,
  queryFn:({pageParam})=>cloudRequest(`/conversations?limit=24&offset=${pageParam}`),
  getNextPageParam:(p,pages)=>p.length===24?pages.length*24:undefined,refetchInterval:5000,refetchIntervalInBackground:false});
 const rows=list.data?.pages.flat()||[];
 const matching=rows.filter((c:any)=>(!productId||c.product_id===productId)&&(!orderId||(c.order_id===orderId&&c.seller_id===sellerId)));
 const detail=useQuery({queryKey:['conversation',email,selected],enabled:!!selected,queryFn:()=>cloudRequest(`/conversations/${selected}`),refetchInterval:5000,refetchIntervalInBackground:false});
 const active=detail.data||rows.find((c:any)=>c.id===selected);
 const messages=useInfiniteQuery({queryKey:['messages',email,selected],enabled:!!selected,initialPageParam:0,
  queryFn:({pageParam})=>cloudRequest(`/conversations/${selected}/messages?limit=50&offset=${pageParam}`),
  getNextPageParam:(p,pages)=>p.length===50?pages.length*50:undefined,refetchInterval:5000,refetchIntervalInBackground:false});
 const start=useMutation({mutationFn:()=>cloudRequest('/conversations',productId?{product_id:productId}:{order_id:orderId,seller_id:sellerId}),
  onSuccess:r=>{setSelected(r.id);cache.setQueryData(['conversation',email,r.id],r);cache.invalidateQueries({queryKey:['conversations',email]});}});
 const send=useMutation({mutationFn:()=>cloudRequest(`/conversations/${selected}/messages`,{body,submission_key:key}),onSuccess:async()=>{
  setBody('');setKey(submissionKey());setSent(true);
  void Promise.all([cache.invalidateQueries({queryKey:['messages',email,selected]}),cache.invalidateQueries({queryKey:['conversations',email]}),
   cache.invalidateQueries({queryKey:['notifications']}),cache.invalidateQueries({queryKey:['seller-notifications']})]);
 }});
 function refresh(){void list.refetch();if(selected){void messages.refetch();void detail.refetch();}}
 return <View style={{gap:12}}>
  <Pressable accessibilityRole="button" onPress={refresh}><Text style={ui.muted}>Refresh messages</Text></Pressable>
  <Status query={list}/>
  {selected===''&&<>
   {recipientName!==''&&<Text style={ui.title}>To: {recipientName}</Text>}
   {matching.map((c:any)=><Pressable key={c.id} accessibilityRole="button" onPress={()=>{setSelected(c.id);setSent(false);}} style={{paddingVertical:12}}>
    <Text style={ui.title}>{c.counterparty_name||'Conversation'}</Text>
    <Text style={ui.muted}>{c.subject||(c.order_id?'Order conversation':'Product enquiry')}</Text>
    <Text style={ui.muted}>{c.last_message||'No messages sent yet.'}</Text>
    {c.seller_available===false&&<Text style={ui.muted}>Seller currently unavailable</Text>}
   </Pressable>)}
   {!list.isPending&&!list.isError&&matching.length===0&&<Text style={ui.empty}>No conversations yet.</Text>}
   {list.hasNextPage&&<GradientButton title="More Conversations" onPress={()=>void list.fetchNextPage()}/>}
   {Boolean(productId||orderId)&&<GradientButton title="Start Conversation" loading={start.isPending} onPress={()=>start.mutate()}/>}
  </>}
  {selected!==''&&<>
   <Pressable accessibilityRole="button" onPress={()=>{setSelected('');setSent(false);}}><Text style={ui.muted}>All conversations</Text></Pressable>
   <Text style={ui.title}>{active?.counterparty_name||recipientName||'Conversation'}</Text>
   {active?.subject&&<Text style={ui.muted}>{active.subject}</Text>}
   <Status query={detail}/><Status query={messages}/>
   {messages.hasNextPage&&<GradientButton title="Older Messages" onPress={()=>void messages.fetchNextPage()}/>}
   {[...(messages.data?.pages.flat()||[])].reverse().map((m:any)=><View key={m.id}>
    <Text style={ui.muted}>{m.own?'You':active?.counterparty_name||'Other participant'} | {new Date(m.created_at).toLocaleString()}</Text>
    <Text style={ui.title}>{m.body}</Text>
   </View>)}
   {active?.seller_available===false?<Text accessibilityRole="alert" style={ui.muted}>This seller is currently unavailable for messages. Your existing conversation is saved.</Text>:<>
    <TextInput accessibilityLabel="Message" placeholder="Write a message" multiline style={input} value={body} maxLength={4000} onChangeText={v=>{setBody(v);setKey(submissionKey());setSent(false);}}/>
    <GradientButton title="Send Message" loading={send.isPending} onPress={()=>send.mutate()}/>
   </>}
   {sent&&<Text accessibilityRole="alert" style={ui.muted}>Message sent and saved in this conversation.</Text>}
   <Text style={ui.muted}>Phone numbers are removed from messages.</Text>
  </>}
  {(start.error||send.error)&&<Text accessibilityRole="alert" style={ui.muted}>{(start.error||send.error)?.message}</Text>}
 </View>;
}

export function DisputePanel({role='customer',orderId='',sellerId=''}:{role?:'customer'|'seller';orderId?:string;sellerId?:string}) {
 const cache=useQueryClient(),[text,setText]=useState('');
 const query=useQuery({queryKey:['disputes',role],queryFn:()=>cloudRequest(role==='seller'?'/seller/disputes':'/me/disputes'),staleTime:30_000});
 const mutation=useMutation({mutationFn:(id?:string)=>role==='seller'?cloudRequest(`/seller/disputes/${id}/respond`,{response:text}):cloudRequest(`/orders/${orderId}/disputes`,{seller_id:sellerId,reason:text}),onSuccess:()=>{setText('');cache.invalidateQueries({queryKey:['disputes']});}});
 return <View style={{gap:10}}><Status query={query}/>{query.data?.filter((d:any)=>!orderId||d.order_id===orderId).map((d:any)=><View key={d.id}><Text style={ui.title}>Dispute: {d.status}</Text><Text style={ui.muted}>{d.reason}</Text><Text style={ui.muted}>{d.response}</Text><Text style={ui.muted}>{d.resolution}</Text>{role==='seller'&&['open','responded'].includes(d.status)&&<><TextInput style={input} accessibilityLabel="Dispute response" placeholder="Your response" value={text} onChangeText={setText}/><GradientButton title="Send Response" loading={mutation.isPending} onPress={()=>mutation.mutate(d.id)}/></>}</View>)}{role==='customer'&&orderId&&sellerId&&<><TextInput style={input} accessibilityLabel="Dispute reason" placeholder="Describe your dispute" value={text} onChangeText={setText}/><GradientButton title="Submit Dispute" loading={mutation.isPending} onPress={()=>mutation.mutate(undefined)}/></>}{mutation.error&&<Text style={ui.muted}>{mutation.error.message}</Text>}</View>;
}

export function SalesReport() {
 const q=useQuery({queryKey:['seller-report'],queryFn:()=>cloudRequest('/seller/reports'),staleTime:30_000});
 return <View style={{gap:10}}><Status query={q}/>{q.data&&<><Text style={ui.title}>Recorded paid product value: NLE {q.data.paid_revenue}</Text><Text style={ui.muted}>Unpaid product totals: NLE {q.data.unpaid_product_total}</Text><Text style={ui.muted}>Pending commission (5%): NLE {q.data.pending_commission}</Text><Text style={ui.muted}>Pending seller share: NLE {q.data.pending_earnings}</Text><Text style={ui.muted}>Cancelled order groups: {q.data.cancelled_groups}</Text><Text style={ui.muted}>Payments are simulated; no money is transferred.</Text></>}</View>;
}
