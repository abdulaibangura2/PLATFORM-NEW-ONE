import {ReceiptViewer} from './ReceiptViewer';
import {Inbox,DisputePanel} from './PlatformPanels';
import React, {useState} from 'react';
import {View,Text,Pressable} from 'react-native';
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
 const [receiptOpen,setReceiptOpen]=useState(false);
 const prefix=role==='seller'?'/seller/orders':'/orders';
 const detail=useQuery({queryKey:['order-detail',role,selected],enabled:!!selected,queryFn:()=>cloudRequest(`${prefix}/${selected}`),staleTime:15_000});
 const rows=query.data?.pages.flatMap(p=>p.items) ?? [];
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
  <Pressable onPress={()=>query.refetch()}><Text style={ui.muted}>Refresh orders</Text></Pressable>
  {query.isPending && <Text style={ui.empty}>Loading orders...</Text>}
  {query.isError && <Pressable onPress={()=>query.refetch()}><Text style={ui.empty}>Could not load orders. Tap to retry.</Text></Pressable>}
  {!query.isPending && !query.isError && !rows.length && <Text style={ui.empty}>No orders yet.</Text>}
  {rows.map((o:any)=><Pressable key={o.id} onPress={()=>{setSelected(o.id);setError('');setSuccess('');}} style={{paddingVertical:18,borderBottomWidth:1,borderBottomColor:'#edf0f8'}}><Text style={ui.title}>#{o.id}</Text><Text style={ui.muted}>{role==='seller'?o.sellers[0]?.status:o.status} | Payment: {o.payment_status}</Text><Text style={ui.muted}>{o.sellers.flatMap((g:any)=>g.items.map((i:any)=>`${i.product.name} x ${i.quantity}`)).join(', ')}</Text><Text style={ui.title}>NLE {role==='seller'?o.sellers[0]?.subtotal:o.total}</Text></Pressable>)}
  {query.hasNextPage && <GradientButton title="Load More Orders" loading={query.isFetchingNextPage} onPress={()=>void query.fetchNextPage()} />}
  {selected && <View style={{paddingVertical:18,gap:12}}><Text style={ui.title}>Order Details</Text>
   {detail.isPending && <Text style={ui.muted}>Loading details...</Text>}
   {detail.isError && <Pressable onPress={()=>detail.refetch()}><Text style={ui.muted}>Could not load details. Tap to retry.</Text></Pressable>}
   {detail.data && <><Text style={ui.muted}>#{detail.data.id} | {detail.data.status}</Text>{role==='customer'&&detail.data.payment_status==='paid'&&<><Text style={[ui.title,{textAlign:'center',marginTop:12}]}>Online Auction Platform</Text><Text style={[ui.muted,{textAlign:'center'}]}>Payment record</Text></>}<Text style={ui.title}>Payment: {detail.data.payment_status}</Text><Text style={ui.muted}>{detail.data.address.name} | {detail.data.address.phone}</Text><Text style={ui.muted}>{detail.data.address.address}, {detail.data.address.area}</Text>
    {detail.data.sellers.map((g:any)=><View key={g.seller_id} style={{gap:8}}><Text style={ui.title}>{g.seller_name} | {g.status}</Text>{g.items.map((i:any)=><View key={i.product_id}><Text style={ui.muted}>{i.product.name} x {i.quantity} at NLE {i.unit_price}</Text><Text style={ui.muted}>Product subtotal: NLE {i.subtotal}</Text></View>)}<Text style={ui.muted}>Delivery: NLE {g.delivery_fee} | Delivery discount: NLE {g.delivery_discount}</Text>{role==='customer'&&<><Inbox orderId={selected} sellerId={g.seller_id}/><DisputePanel orderId={selected} sellerId={g.seller_id}/></>}{role==='seller' && <><DisputePanel role='seller' orderId={selected}/><Text style={ui.muted}>Platform commission (5%): NLE {g.commission}</Text><Text style={ui.muted}>Your 95% seller share: NLE {g.seller_earnings}</Text><Text style={ui.muted}>Seller funds are not transferred.</Text></>}</View>)}
    {role==='customer' && <Text style={ui.title}>{detail.data.payment_status==='paid'?'Amount paid':'Order total'}: NLE {detail.data.total}{detail.data.payment_status!=='paid'&&detail.data.active_total!==detail.data.total?` | Active amount: NLE ${detail.data.active_total}`:''}</Text>}
    {detail.data.payment_status==='paid' && <GradientButton title="See transaction receipt" onPress={()=>setReceiptOpen(true)} />}
    {detail.data.payment_status!=='paid'&&<Text style={ui.muted}>Order fulfilment is available after payment is recorded.</Text>}
    {(role==='seller'?detail.data.sellers[0]?.status:detail.data.status)==='pending_payment' && <GradientButton title={role==='seller'?'Cancel My Order Items':'Cancel Unpaid Order'} loading={busy} onPress={cancel} />}
   </>}
  </View>}
  {!!error && <Text accessibilityRole="alert" style={{color:'#b42346'}}>{error}</Text>}{!!success && <Text accessibilityRole="alert" style={{color:'#16824e'}}>{success}</Text>}
 </View>;
}
