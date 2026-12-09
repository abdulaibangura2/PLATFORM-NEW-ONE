import React, {useState,useEffect} from 'react';
import {View,Text,TextInput,Pressable,Switch,Image} from 'react-native';
import {useQuery,useMutation,useQueryClient,useInfiniteQuery} from '@tanstack/react-query';
import {cloudRequest} from '../api/cloud';
import {submissionKey} from '../api/commerce';
import {useAppStore} from '../store/useAppStore';
import {useSellerStore} from '../store/useSellerStore';
import {ui} from './Commerce';
import {GradientButton} from './GradientButton';
import Ionicons from '@expo/vector-icons/Ionicons';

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
 const cache=useQueryClient(),email=useAppStore(s=>s.email);
 const q=useInfiniteQuery({queryKey:['saved-products',email],refetchOnMount:'always',initialPageParam:0,queryFn:({pageParam})=>cloudRequest(`/me/saved-products?limit=24&offset=${pageParam}`),getNextPageParam:(page,pages)=>page.length===24?pages.length*24:undefined,staleTime:30_000});
 const remove=useMutation({mutationFn:(id:string)=>cloudRequest(`/me/saved-products/${id}`,{saved:false}),onSuccess:(_,id)=>{useAppStore.setState(s=>({favorites:s.favorites.filter(p=>p!==id)}));cache.invalidateQueries({queryKey:['saved-products']});}});
 const rows=q.data?.pages.flat()||[];
 return <View style={activity.root}><PanelIntro icon="heart-outline" title="Your favourite finds" subtitle="Keep the items you love close, and return when you?re ready."/><Status query={q}/>
  {!q.isPending&&!q.isError&&!rows.length&&<EmptyPanel title="No saved items." description="Tap the heart on a product to add it to your collection."/>}
  {rows.map((p:any)=><View key={p.product_id} style={activity.card}><Pressable accessibilityRole="button" accessibilityLabel={`View ${p.name}`} disabled={!p.available} onPress={()=>{useAppStore.getState().setProfileSection(null);useAppStore.getState().openProduct(p.product_id);}} style={activity.row}><ListingImage uri={p.image}/><View style={activity.flex}><Text style={activity.title}>{p.name}</Text><Text style={[activity.tag,!p.available&&activity.unavailable]}>{p.available?'Available to shop':'Currently unavailable'}</Text>{p.price!=null&&<Text style={activity.price}>SLE {p.price}</Text>}</View>{p.available&&<Ionicons name="chevron-forward" size={18} color="#48745A"/>}</Pressable><View style={activity.footer}><Text style={activity.caption}>{p.available?'Open to view product details':'You can remove this saved listing'}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${p.name} from saved items`} disabled={remove.isPending} onPress={()=>remove.mutate(p.product_id)} style={activity.smallButton}><Ionicons name="heart-dislike-outline" size={17} color="#995348"/><Text style={activity.remove}>Remove</Text></Pressable></View></View>)}
  {q.hasNextPage&&<GradientButton title="More Saved Items" loading={q.isFetchingNextPage} onPress={()=>void q.fetchNextPage()}/>}{remove.error&&<Text accessibilityRole="alert" style={activity.error}>{remove.error.message}</Text>}
 </View>;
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
 const save=useMutation({mutationFn:(values:any)=>cloudRequest('/me/preferences',values),onSuccess:r=>{useAppStore.setState({paymentMethod:r.payment_preference});useSellerStore.setState({showReadNotices:r.show_read_notifications});cache.setQueryData(['preferences'],r);}});
 const choices=(key:string,options:{value:string;label:string;detail:string}[])=>options.map(option=><Pressable key={option.value} accessibilityRole="radio" accessibilityState={{checked:query.data[key]===option.value,disabled:save.isPending}} disabled={save.isPending} onPress={()=>save.mutate({...query.data,[key]:option.value})} style={{flexDirection:'row',alignItems:'center',gap:12,padding:14,borderRadius:14,borderWidth:1,borderColor:query.data[key]===option.value?'#83B69A':'#E5EBE6',backgroundColor:query.data[key]===option.value?'#EFF7F0':'#FFFFFF'}}><View style={{flex:1}}><Text style={{fontSize:14,fontWeight:'600',color:'#20392C'}}>{option.label}</Text><Text style={{fontSize:12,color:'#718177',marginTop:4}}>{option.detail}</Text></View><Ionicons name={query.data[key]===option.value?'radio-button-on':'radio-button-off'} size={22} color={query.data[key]===option.value?'#16824E':'#89968D'}/></Pressable>);
 return <View style={{gap:12}}><Text style={{fontSize:13,lineHeight:20,color:'#627568'}}>Make your account work for you. Preferences save automatically.</Text><Status query={query}/>{query.data&&<>
 <Text style={{fontSize:15,fontWeight:'700',color:'#20392C',marginTop:10}}>Time zone</Text><Text style={{fontSize:12,color:'#718177'}}>Choose your preferred display time zone.</Text>{choices('time_zone',[{value:'Atlantic/Reykjavik',label:'Reykjav?k',detail:'Atlantic / Reykjavik'},{value:'Africa/Freetown',label:'Freetown',detail:'Africa / Freetown'},{value:'Europe/London',label:'London',detail:'Europe / London'}])}
 <Text style={{fontSize:15,fontWeight:'700',color:'#20392C',marginTop:12}}>Notifications</Text><View style={{flexDirection:'row',alignItems:'center',gap:12,padding:16,borderRadius:14,backgroundColor:'#F3F7F2'}}><View style={{flex:1}}><Text style={{fontSize:14,fontWeight:'600',color:'#20392C'}}>Show read notifications</Text><Text style={{fontSize:12,lineHeight:18,color:'#718177',marginTop:4}}>Keep previously read updates in your notification list.</Text></View><Switch accessibilityLabel="Show read notifications" disabled={save.isPending} trackColor={{false:'#D6DFD7',true:'#16824E'}} value={query.data.show_read_notifications} onValueChange={v=>save.mutate({...query.data,show_read_notifications:v})}/></View>
 <Text style={{fontSize:15,fontWeight:'700',color:'#20392C',marginTop:12}}>Preferred payment method</Text><Text style={{fontSize:12,color:'#718177'}}>This preference does not collect a payment.</Text>{choices('payment_preference',[{value:'mobile',label:'Mobile money',detail:'Pay using your mobile wallet'},{value:'card',label:'Card',detail:'Debit or credit card'},{value:'bank',label:'Bank transfer',detail:'Pay from your bank account'}])}</>}
 {save.isPending&&<Text accessibilityLiveRegion="polite" style={ui.muted}>Saving preference...</Text>}{save.isSuccess&&!save.isPending&&<Text accessibilityLiveRegion="polite" style={{color:'#16824E'}}>Preferences saved</Text>}{save.error&&<Text accessibilityRole="alert" style={{color:'#A43C36'}}>{save.error.message}</Text>}</View>;
}

export function BidActivity() {
 const email=useAppStore(s=>s.email);
 const query=useInfiniteQuery({queryKey:['my-bids',email],refetchOnMount:'always',initialPageParam:0,queryFn:({pageParam})=>cloudRequest(`/me/bids?limit=24&offset=${pageParam}`),getNextPageParam:(p,pages)=>p.length===24?pages.length*24:undefined,staleTime:30_000});
 const rows=query.data?.pages.flat()||[];
 return <View style={activity.root}><PanelIntro icon="hammer-outline" title="Your auction activity" subtitle="Review your bids and open an auction for the latest updates."/><Status query={query}/>
  {!query.isPending&&!query.isError&&rows.length===0&&<EmptyPanel title="No bids yet." description="Your bid history will appear here after you join an auction."/>}
  {rows.map((b:any)=><Pressable accessibilityRole="button" accessibilityLabel={`View auction ${b.name}`} key={b.id} style={activity.card} onPress={()=>{useAppStore.setState({selectedAuctionId:b.auction_id});useAppStore.getState().setProfileSection(null);useAppStore.getState().navigate('auction');}}><View style={activity.row}><View style={activity.icon}><Ionicons name={b.is_winner?'trophy-outline':'hammer-outline'} size={24} color="#247448"/></View><View style={activity.flex}><Text style={activity.title}>{b.name}</Text><Text style={activity.caption}>{formatActivityDate(b.created_at)}</Text></View><Ionicons name="chevron-forward" size={18} color="#48745A"/></View><View style={activity.footer}><View style={activity.flex}><Text style={activity.caption}>Your bid</Text><Text style={activity.price}>SLE {b.amount}</Text></View><Text style={[activity.tag,b.status==='closed'&&!b.is_winner&&activity.unavailable]}>{b.is_winner?'You won':b.status==='published'?'Auction open':b.status==='closed'?'Auction closed':String(b.status).replace(/_/g,' ')}</Text></View></Pressable>)}
  {query.hasNextPage&&<GradientButton title="More Bids" loading={query.isFetchingNextPage} onPress={()=>void query.fetchNextPage()}/>}
 </View>;
}

export function Inbox({conversationId='',productId='',orderId='',sellerId='',recipientName=''}:{conversationId?:string;productId?:string;orderId?:string;sellerId?:string;recipientName?:string}) {
 const email=useAppStore(s=>s.email),cache=useQueryClient();
 const [selected,setSelected]=useState(conversationId),[body,setBody]=useState(''),[key,setKey]=useState(submissionKey),[sent,setSent]=useState(false);
 useEffect(()=>{setSelected(conversationId);setBody('');setSent(false);},[conversationId,email]);
 const list=useInfiniteQuery({queryKey:['conversations',email],refetchOnMount:'always',initialPageParam:0,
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
 return <View style={activity.root}>
  <View style={activity.row}><View style={activity.flex}><Text style={activity.heading}>{selected?'Conversation':'Your inbox'}</Text><Text style={activity.caption}>{selected?'Messages are saved with this conversation.':'Product questions and order updates, together.'}</Text></View><Pressable accessibilityRole="button" onPress={refresh} style={activity.smallButton}><Ionicons name="refresh-outline" size={18} color="#247448"/><Text style={activity.link}>Refresh messages</Text></Pressable></View>
  <Status query={list}/>
  {selected===''&&<>
   {recipientName!==''&&<Text style={activity.title}>To: {recipientName}</Text>}
   {matching.map((c:any)=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Open conversation with ${c.counterparty_name||'seller'}`} onPress={()=>{setSelected(c.id);setBody('');setKey(submissionKey());setSent(false);}} style={activity.card}><View style={activity.row}><View style={activity.avatar}><Text style={activity.initial}>{(c.counterparty_name||'S').slice(0,1).toUpperCase()}</Text></View><View style={activity.flex}><Text style={activity.title}>{c.counterparty_name||'Conversation'}</Text><Text style={activity.caption}>{c.subject||(c.order_id?'Order conversation':'Product enquiry')}</Text></View><Ionicons name="chevron-forward" size={18} color="#48745A"/></View><Text numberOfLines={2} style={activity.preview}>{c.last_message||'No messages sent yet.'}</Text>{c.seller_available===false&&<Text style={activity.unavailable}>Seller currently unavailable</Text>}</Pressable>)}
   {!list.isPending&&!list.isError&&matching.length===0&&<EmptyPanel title="No conversations yet." description="Contact a seller from a product or order to start a conversation."/>}
   {list.hasNextPage&&<GradientButton title="More Conversations" loading={list.isFetchingNextPage} onPress={()=>void list.fetchNextPage()}/>}
   {Boolean(productId||orderId)&&<GradientButton title="Start Conversation" loading={start.isPending} onPress={()=>start.mutate()}/>}
  </>}
  {selected!==''&&<>
   <Pressable accessibilityRole="button" onPress={()=>{setSelected('');setBody('');setKey(submissionKey());setSent(false);}} style={activity.back}><Ionicons name="arrow-back" size={18} color="#247448"/><Text style={activity.link}>All conversations</Text></Pressable>
   <View style={activity.conversationHeader}><View style={activity.avatar}><Ionicons name="chatbubbles-outline" size={22} color="#247448"/></View><View style={activity.flex}><Text style={activity.title}>{active?.counterparty_name||recipientName||'Conversation'}</Text>{active?.subject&&<Text style={activity.caption}>{active.subject}</Text>}</View></View>
   <Status query={detail}/><Status query={messages}/>
   {messages.hasNextPage&&<GradientButton title="Older Messages" loading={messages.isFetchingNextPage} onPress={()=>void messages.fetchNextPage()}/>}
   {!messages.isPending&&!messages.isError&&messages.data?.pages.flat().length===0&&<Text style={activity.caption}>Start with a question about the product or your order.</Text>}
   {[...(messages.data?.pages.flat()||[])].reverse().map((m:any)=><View key={m.id} style={[activity.bubble,m.own?activity.ownBubble:activity.otherBubble]}><Text style={activity.sender}>{m.own?'You':active?.counterparty_name||'Other participant'}</Text><Text selectable style={activity.message}>{m.body}</Text><Text style={activity.timestamp}>{formatActivityDate(m.created_at,true)}</Text></View>)}
   {active?.seller_available===false?<Text accessibilityRole="alert" style={activity.unavailable}>This seller is currently unavailable for messages. Your existing conversation is saved.</Text>:<View style={activity.composer}>
    <Text style={activity.title}>Reply</Text><TextInput accessibilityLabel="Message" placeholder="Write a message?" placeholderTextColor="#7B8B80" multiline style={activity.messageInput} value={body} maxLength={4000} editable={!send.isPending} onChangeText={v=>{setBody(v);setKey(submissionKey());setSent(false);}}/>
    <View style={activity.footer}><Text style={activity.caption}>{body.length}/4000</Text><Text style={activity.caption}>Phone numbers are removed from messages.</Text></View>
    <GradientButton title="Send Message" loading={send.isPending} disabled={!body.trim()||detail.isPending||detail.isError} onPress={()=>{if(body.trim())send.mutate();}}/>
   </View>}
   {sent&&<Text accessibilityRole="alert" style={activity.link}>Message sent and saved in this conversation.</Text>}
  </>}
  {(start.error||send.error)&&<Text accessibilityRole="alert" style={activity.error}>{(start.error||send.error)?.message}</Text>}
 </View>;
}

export function DisputePanel({role='customer',orderId='',sellerId=''}:{role?:'customer'|'seller';orderId?:string;sellerId?:string}) {
 const cache=useQueryClient(),[text,setText]=useState('');
 const query=useQuery({queryKey:['disputes',role],queryFn:()=>cloudRequest(role==='seller'?'/seller/disputes':'/me/disputes'),staleTime:30_000});
 const mutation=useMutation({mutationFn:(id?:string)=>role==='seller'?cloudRequest(`/seller/disputes/${id}/respond`,{response:text}):cloudRequest(`/orders/${orderId}/disputes`,{seller_id:sellerId,reason:text}),onSuccess:()=>{setText('');cache.invalidateQueries({queryKey:['disputes']});}});
 if(role==='seller') {
  const disputes=query.data?.filter((d:any)=>!orderId||d.order_id===orderId);
  return <View style={{gap:12}}><Status query={query}/>{disputes?.length===0&&<Text style={{fontSize:12,color:'#718477'}}>No disputes on this page.</Text>}{disputes?.map((d:any)=><View key={d.id} style={{gap:12,padding:14,backgroundColor:'#F6F8F6',borderRadius:12,borderWidth:1,borderColor:'#E5EBE6'}}><Text style={{alignSelf:'flex-start',fontSize:11,fontWeight:'600',color:'#86621E',backgroundColor:'#FFF0D4',paddingHorizontal:10,paddingVertical:6,borderRadius:7,textTransform:'capitalize'}}>{d.status}</Text>{[['Buyer complaint',d.reason],['Your response',d.response],['Resolution',d.resolution]].filter(([,value])=>!!value).map(([label,value])=><View key={label} style={{gap:5}}><Text style={{fontSize:11,fontWeight:'700',color:'#526B5C'}}>{label}</Text><Text style={{fontSize:13,lineHeight:21,color:'#344D3E'}}>{value}</Text></View>)}{['open','responded'].includes(d.status)&&<><TextInput style={[input,{minHeight:90,textAlignVertical:'top',backgroundColor:'#FFFFFF',fontSize:13}]} multiline accessibilityLabel="Dispute response" placeholder="Explain your response to the buyer…" placeholderTextColor="#7A8B7E" value={text} onChangeText={setText}/><GradientButton title="Send Response" loading={mutation.isPending} onPress={()=>mutation.mutate(d.id)}/></>}</View>)}{mutation.error&&<Text accessibilityRole="alert" style={{fontSize:12,color:'#A44040'}}>{mutation.error.message}</Text>}</View>;
 }
 return <View style={{gap:10}}><Status query={query}/>{query.data?.filter((d:any)=>!orderId||d.order_id===orderId).map((d:any)=><View key={d.id}><Text style={ui.title}>Dispute: {d.status}</Text><Text style={ui.muted}>{d.reason}</Text><Text style={ui.muted}>{d.response}</Text><Text style={ui.muted}>{d.resolution}</Text>{role==='seller'&&['open','responded'].includes(d.status)&&<><TextInput style={input} accessibilityLabel="Dispute response" placeholder="Your response" value={text} onChangeText={setText}/><GradientButton title="Send Response" loading={mutation.isPending} onPress={()=>mutation.mutate(d.id)}/></>}</View>)}{role==='customer'&&orderId&&sellerId&&<><TextInput style={input} accessibilityLabel="Dispute reason" placeholder="Describe your dispute" value={text} onChangeText={setText}/><GradientButton title="Submit Dispute" loading={mutation.isPending} onPress={()=>mutation.mutate(undefined)}/></>}{mutation.error&&<Text style={ui.muted}>{mutation.error.message}</Text>}</View>;
}


function formatActivityDate(value?:string,time=false) {
 if(!value||Number.isNaN(Date.parse(value)))return 'Date not recorded';
 return time?new Date(value).toLocaleString():new Date(value).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});
}
function ListingImage({uri}:{uri?:string}) {
 const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[uri]);
 return uri&&!failed?<Image source={{uri}} accessibilityLabel="Saved product" style={activity.image} resizeMode="cover" onError={()=>setFailed(true)}/>:<View style={activity.imagePlaceholder}><Ionicons name="bag-handle-outline" size={28} color="#59846B"/></View>;
}
function PanelIntro({icon,title,subtitle}:{icon:React.ComponentProps<typeof Ionicons>['name'];title:string;subtitle:string}) {
 return <View style={activity.intro}><View style={activity.icon}><Ionicons name={icon} size={25} color="#247448"/></View><View style={activity.flex}><Text accessibilityRole="header" style={activity.heading}>{title}</Text><Text style={activity.caption}>{subtitle}</Text></View></View>;
}
function EmptyPanel({title,description}:{title:string;description:string}) {
 return <View style={activity.empty}><Ionicons name="file-tray-outline" size={32} color="#59846B"/><Text style={activity.title}>{title}</Text><Text style={activity.emptyCopy}>{description}</Text></View>;
}
const activity = {
 root:{gap:14},flex:{flex:1,minWidth:0},row:{flexDirection:'row',alignItems:'center',gap:12},
 intro:{flexDirection:'row',alignItems:'center',gap:12,padding:16,borderRadius:16,backgroundColor:'#EBF4ED'},
 heading:{fontSize:18,fontWeight:'700',color:'#254732'},title:{fontSize:14,fontWeight:'600',color:'#294333',lineHeight:21},caption:{fontSize:11,color:'#728177',lineHeight:17,flexShrink:1,marginTop:3},
 card:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#DFE8E1',borderRadius:16,padding:14,gap:12},
 icon:{width:44,height:44,borderRadius:13,backgroundColor:'#DCEEDF',alignItems:'center',justifyContent:'center'},
 image:{width:78,height:88,borderRadius:12,backgroundColor:'#EFF4F0'},imagePlaceholder:{width:78,height:88,borderRadius:12,backgroundColor:'#EFF4F0',alignItems:'center',justifyContent:'center'},
 price:{fontSize:19,fontWeight:'700',color:'#21613D',marginTop:6},tag:{alignSelf:'flex-start',fontSize:10,fontWeight:'600',color:'#287647',backgroundColor:'#E9F5EC',paddingHorizontal:9,paddingVertical:5,borderRadius:8,marginTop:5},
 unavailable:{fontSize:11,color:'#926038',lineHeight:18},footer:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,borderTopWidth:1,borderTopColor:'#EEF2EF',paddingTop:10,flexWrap:'wrap'},
 smallButton:{minHeight:44,paddingHorizontal:8,flexDirection:'row',gap:5,alignItems:'center',justifyContent:'center'},remove:{fontSize:11,color:'#995348',fontWeight:'600'},link:{fontSize:12,color:'#247448',fontWeight:'600'},
 empty:{alignItems:'center',padding:24,gap:12,borderRadius:16,backgroundColor:'#F5F8F5'},emptyCopy:{fontSize:12,color:'#728177',lineHeight:20,textAlign:'center'},error:{fontSize:12,color:'#A24646',lineHeight:19},
 avatar:{width:42,height:42,borderRadius:21,backgroundColor:'#E7F1E9',alignItems:'center',justifyContent:'center'},initial:{fontSize:18,color:'#287347',fontWeight:'700'},preview:{fontSize:13,lineHeight:20,color:'#6C7D72'},
 back:{flexDirection:'row',alignItems:'center',gap:8,minHeight:44},conversationHeader:{flexDirection:'row',alignItems:'center',gap:12,padding:14,backgroundColor:'#F1F7F2',borderRadius:14},
 bubble:{maxWidth:'90%',borderRadius:16,padding:13,gap:6},ownBubble:{alignSelf:'flex-end',backgroundColor:'#DFF0E3',borderBottomRightRadius:4},otherBubble:{alignSelf:'flex-start',backgroundColor:'#F0F3F1',borderBottomLeftRadius:4},sender:{fontSize:10,fontWeight:'600',color:'#4C7158'},message:{fontSize:14,lineHeight:22,color:'#284132'},timestamp:{fontSize:9,color:'#748379',textAlign:'right'},
 composer:{padding:14,borderWidth:1,borderColor:'#DDE7DF',borderRadius:15,backgroundColor:'#FAFCFA',gap:10,marginTop:8},messageInput:{minHeight:90,maxHeight:180,textAlignVertical:'top',padding:12,borderRadius:10,backgroundColor:'#FFF',borderWidth:1,borderColor:'#DFE8E1',fontSize:14,color:'#284132'},
} as const;
