import Ionicons from '@expo/vector-icons/Ionicons';
import { SellerSheet } from './SellerUI';
import { decimalMoney } from '../api/money';
import {ReceiptViewer} from './ReceiptViewer';
import {Inbox,DisputePanel} from './PlatformPanels';
import React, {useState} from 'react';
import {View,Text,Pressable,TextInput,ScrollView,StyleSheet} from 'react-native';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {cloudRequest} from '../api/cloud';
import {useOrders} from '../api/commerce';
import {ui} from './Commerce';
import {GradientButton} from './GradientButton';
import {BuyerOrders} from './BuyerOrders';

export function OrderHistory({role='customer'}:{role?:'customer'|'seller'}) {
 return role === 'customer' ? <BuyerOrders /> : <LegacyOrderHistory role={role} />;
}

function LegacyOrderHistory({role='customer'}:{role?:'customer'|'seller'}) {
 const query=useOrders(role),cache=useQueryClient();
 const [selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('All');
 const [receiptOpen,setReceiptOpen]=useState(false);
 const prefix=role==='seller'?'/seller/orders':'/orders';
 const detail=useQuery({queryKey:['order-detail',role,selected],enabled:!!selected,queryFn:()=>cloudRequest(`${prefix}/${selected}`),staleTime:15_000});
 const rows=query.data?.pages.flatMap(p=>p.items) ?? [];
 const filtered=rows.filter((o:any)=>{const status=o.sellers?.[0]?.status||o.status;return (filter==='All'||(filter==='Unpaid'?o.payment_status!=='paid'&&status!=='cancelled':filter==='Paid'?o.payment_status==='paid'&&status!=='cancelled':status==='cancelled'))&&`${o.id} ${o.address?.name||''} ${(o.sellers||[]).flatMap((g:any)=>g.items.map((i:any)=>i.product.name)).join(' ')}`.toLowerCase().includes(search.trim().toLowerCase());});
 async function cancel() {
  setBusy(true);setError('');setSuccess('');
  try {
   if(role==='seller')await cloudRequest(`${prefix}/${selected}/status`,{status:'cancelled'},undefined,'PATCH');
   else await cloudRequest(`${prefix}/${selected}/cancel`,{});
   setSuccess('Cancellation saved. Reserved stock was restored.');
   await cache.invalidateQueries({queryKey:['orders']});await cache.invalidateQueries({queryKey:['order-detail']});
   await cache.invalidateQueries({queryKey:['products']});await cache.invalidateQueries({queryKey:['seller-products']});
  }catch(e){setError(e instanceof Error?e.message:'Could not cancel order.');}finally{setBusy(false);}
 }
 return <View style={{gap:14}}>
  {receiptOpen && selected && <ReceiptViewer orderId={selected} role={role} onClose={()=>setReceiptOpen(false)} />}
  <View style={s.toolbar}><Text style={s.heading}>Order history</Text><Pressable accessibilityRole="button" accessibilityLabel="Refresh orders" onPress={()=>void query.refetch()} style={s.refresh}><Ionicons name="refresh-outline" size={18} color="#226C48"/><Text style={s.link}>{query.isFetching?'Refreshing...':'Refresh'}</Text></Pressable></View>
  <View style={s.search}><Ionicons name="search-outline" size={19} color="#718177"/><TextInput accessibilityLabel="Search loaded orders" placeholder="Search by order, customer or product" placeholderTextColor="#718177" value={search} onChangeText={setSearch} style={s.input}/></View>
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{['All','Unpaid','Paid','Cancelled'].map(value=><Pressable accessibilityRole="button" accessibilityState={{selected:filter===value}} key={value} onPress={()=>setFilter(value)} style={[s.chip,filter===value&&s.activeChip]}><Text style={[s.chipText,filter===value&&{color:'#FFFFFF'}]}>{value}</Text></Pressable>)}</ScrollView>
  <Text style={s.caption}>Search and filters apply to loaded orders.</Text>
  {query.isPending && <Text style={ui.empty}>Loading orders...</Text>}
  {query.isError && <Pressable onPress={()=>query.refetch()}><Text style={ui.empty}>Could not load orders. Tap to retry.</Text></Pressable>}
  {!query.isPending && !query.isError && !rows.length && <Text style={ui.empty}>No orders yet.</Text>}
  {filtered.map((o:any)=>{const group=o.sellers?.[0],status=group?.status||o.status,items=group?.items||[];return <Pressable accessibilityRole="button" accessibilityLabel={`View order ${o.id}`} key={o.id} onPress={()=>{setSelected(o.id);setError('');setSuccess('');}} style={s.card}><View style={s.toolbar}><View style={s.orderIcon}><Ionicons name="bag-handle-outline" size={22} color="#247448"/></View><View style={{flex:1}}><Text style={s.heading}>{o.address?.name||'Customer'}</Text><Text numberOfLines={1} style={s.caption}>Order #{o.id}</Text></View><Ionicons name="chevron-forward" size={18} color="#718177"/></View><Text style={s.products} numberOfLines={2}>{items.map((i:any)=>`${i.product.name} ? ${i.quantity}`).join(', ')}</Text><View style={s.toolbar}><Text style={[s.badge,status==='cancelled'&&s.cancelled]}>{String(status).replace(/_/g,' ')}</Text><Text style={s.amount}>SLE {decimalMoney(group?.subtotal??'0')}</Text></View><View style={s.cardFooter}><Ionicons name={o.payment_status==='paid'?'checkmark-circle-outline':'time-outline'} size={16} color={o.payment_status==='paid'?'#247448':'#93651B'}/><Text style={s.caption}>{o.payment_status==='paid'?'Payment recorded':`Payment: ${String(o.payment_status).replace(/_/g,' ')}`}</Text><Text style={[s.caption,{marginLeft:'auto'}]}>Product subtotal</Text></View></Pressable>})}
  {!query.isPending&&!query.isError&&rows.length>0&&filtered.length===0&&<Text style={ui.empty}>No matching orders. Try another search or filter.</Text>}
  {query.hasNextPage && <GradientButton title="Load More Orders" loading={query.isFetchingNextPage} onPress={()=>void query.fetchNextPage()} />}
  {selected && <SellerSheet title="Order details" visible={!receiptOpen} onClose={()=>setSelected('')}><View style={s.detail}>
   {detail.isPending && <Text style={ui.muted}>Loading details...</Text>}
   {detail.isError && <Pressable onPress={()=>detail.refetch()}><Text style={ui.muted}>Could not load details. Tap to retry.</Text></Pressable>}
   {detail.data && <><Text style={ui.muted}>#{detail.data.id} | {detail.data.status}</Text>{role==='customer'&&detail.data.payment_status==='paid'&&<><Text style={[ui.title,{textAlign:'center',marginTop:12}]}>Online Auction Platform</Text><Text style={[ui.muted,{textAlign:'center'}]}>Payment record</Text></>}<Text style={ui.title}>Payment: {detail.data.payment_status}</Text><Text style={ui.muted}>{detail.data.address.name} | {detail.data.address.phone}</Text><Text style={ui.muted}>{detail.data.address.address}, {detail.data.address.area}</Text>
    {detail.data.sellers.map((g:any)=><View key={g.seller_id} style={{gap:8}}><Text style={ui.title}>{g.seller_name} | {g.status}</Text>{g.items.map((i:any)=><View key={i.product_id}><Text style={ui.muted}>{i.product.name} x {i.quantity} at NLE {i.unit_price}</Text><Text style={ui.muted}>Product subtotal: NLE {i.subtotal}</Text></View>)}<Text style={ui.muted}>Delivery: NLE {g.delivery_fee} | Delivery discount: NLE {g.delivery_discount}</Text>{role==='customer'&&<><Inbox orderId={selected} sellerId={g.seller_id}/><DisputePanel orderId={selected} sellerId={g.seller_id}/></>}{role==='seller' && <><DisputePanel role='seller' orderId={selected}/><Text style={ui.muted}>Platform commission (5%): NLE {g.commission}</Text><Text style={ui.muted}>Your 95% seller share: NLE {g.seller_earnings}</Text><Text style={ui.muted}>Seller funds are not transferred.</Text></>}</View>)}
    {role==='customer' && <Text style={ui.title}>{detail.data.payment_status==='paid'?'Amount paid':'Order total'}: NLE {detail.data.total}{detail.data.payment_status!=='paid'&&detail.data.active_total!==detail.data.total?` | Active amount: NLE ${detail.data.active_total}`:''}</Text>}
    {detail.data.payment_status==='paid' && <GradientButton title="See transaction receipt" onPress={()=>setReceiptOpen(true)} />}
    {detail.data.payment_status!=='paid'&&<Text style={ui.muted}>Order fulfilment is available after payment is recorded.</Text>}
    {(role==='seller'?detail.data.sellers[0]?.status:detail.data.status)==='pending_payment' && <GradientButton title={role==='seller'?'Cancel My Order Items':'Cancel Unpaid Order'} loading={busy} onPress={cancel} />}
   </>}
  {!!error && <Text accessibilityRole="alert" style={{color:'#b42346'}}>{error}</Text>}{!!success && <Text accessibilityRole="alert" style={{color:'#16824e'}}>{success}</Text>}
  </View></SellerSheet>}
 </View>;
}

const s=StyleSheet.create({toolbar:{flexDirection:'row',alignItems:'center',gap:10,justifyContent:'space-between'},heading:{fontSize:15,fontWeight:'700',color:'#20392C'},refresh:{flexDirection:'row',gap:6,alignItems:'center',minHeight:44},link:{color:'#226C48',fontSize:12,fontWeight:'600'},search:{flexDirection:'row',alignItems:'center',gap:10,borderWidth:1,borderColor:'#DFE7DD',borderRadius:14,backgroundColor:'#FFFFFF',paddingHorizontal:14},input:{flex:1,minWidth:0,minHeight:48,color:'#20392C',fontSize:13},chip:{borderRadius:22,paddingHorizontal:18,minHeight:42,justifyContent:'center',backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#DFE7DD'},activeChip:{backgroundColor:'#164F38',borderColor:'#164F38'},chipText:{fontSize:12,fontWeight:'600',color:'#627568'},caption:{fontSize:11,lineHeight:17,color:'#718177'},card:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#E3EAE0',borderRadius:18,padding:16,gap:14},orderIcon:{width:42,height:42,borderRadius:13,backgroundColor:'#EFF5EC',alignItems:'center',justifyContent:'center'},products:{fontSize:13,lineHeight:20,color:'#52675A'},badge:{fontSize:11,fontWeight:'600',color:'#247448',backgroundColor:'#EDF6ED',paddingHorizontal:10,paddingVertical:6,borderRadius:8,textTransform:'capitalize',flexShrink:1},cancelled:{color:'#984C43',backgroundColor:'#FCF0ED'},amount:{fontSize:17,fontWeight:'700',color:'#20392C',flexShrink:1},cardFooter:{flexDirection:'row',alignItems:'center',gap:6,paddingTop:12,borderTopWidth:1,borderTopColor:'#EDF1E9',flexWrap:'wrap'},detail:{gap:14,paddingBottom:12}});
