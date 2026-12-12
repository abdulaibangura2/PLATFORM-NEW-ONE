import { apiUrl, cloudRequest } from '../api/cloud';
import {submissionKey} from '../api/commerce';
import {AddressBook} from '../components/PlatformPanels';
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, ScrollView, Pressable, Modal, TextInput, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useMutation,useInfiniteQuery,useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getAuction } from '../api/account';
import { Header, money, ui, ProductLoadState } from '../components/Commerce';
import { GradientButton } from '../components/GradientButton';
import { CartProductImage } from '../components/CartProductImage';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
export function LiveAuctionScreen() {
  const {navigate,selectedAuctionId,email,name:profileName,profilePhoto}=useAppStore();
  const cache=useQueryClient();
  const list=useInfiniteQuery({queryKey:['auction-list',email],enabled:!!apiUrl,initialPageParam:0,
    queryFn:({pageParam})=>cloudRequest(`/auctions?limit=24&offset=${pageParam}`),getNextPageParam:(p,pages)=>p.items.length===24?pages.length*24:undefined,staleTime:4000,refetchOnWindowFocus:false,refetchInterval:5000,refetchIntervalInBackground:false});
  const activeId=selectedAuctionId || list.data?.pages[0]?.items[0]?.id;
  // Pin the first selection so list polling cannot silently replace the hero.
  useEffect(()=>{if(!selectedAuctionId && activeId)useAppStore.setState({selectedAuctionId:activeId});},[selectedAuctionId,activeId]);
  const query=useQuery({queryKey:['auction',email,activeId],enabled:!!apiUrl && !!activeId,queryFn:()=>getAuction(activeId,false),staleTime:4000,refetchOnWindowFocus:false,refetchInterval:5000,refetchIntervalInBackground:false});
  const data=query.data;
  const history=useInfiniteQuery({queryKey:['auction-bids',email,data?.id],enabled:!!apiUrl && !!data?.id,initialPageParam:0,
    queryFn:({pageParam})=>cloudRequest(`/auctions/${data!.id}/bids?limit=24&offset=${pageParam}`),getNextPageParam:(p,pages)=>p.length===24?pages.length*24:undefined,staleTime:4000,refetchOnWindowFocus:false,refetchInterval:5000,refetchIntervalInBackground:false});
  const bids=Array.from(new Map<string,any>((history.data?.pages.flat() ?? []).map((bid:any)=>[bid.id,bid])).values());
  const [now,setNow]=useState(Date.now()),[bidding,setBidding]=useState(false),[success,setSuccess]=useState(false),[showHistory,setShowHistory]=useState(true);
  const request=useRef<{auctionId:string;amount:string;submission_key:string}|null>(null);
  const inFlight=useRef(false);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  useEffect(()=>{setBidding(false);setSuccess(false);request.current=null;},[selectedAuctionId]);
  // dataUpdatedAt is the local receipt time paired with the API's server clock
  // snapshot. Advancing from this fixed pair prevents periodic refreshes from
  // resetting the countdown's clock anchor.
  const serverNow=typeof data?.serverTime==='number' && query.dataUpdatedAt
    ? data.serverTime + Math.max(0,now-query.dataUpdatedAt)
    : now;
  const seconds=Math.max(0,Math.ceil(((data?.endsAt ?? serverNow)-serverNow)/1000));
  const startsIn=Math.max(0,Math.ceil(((data?.startsAt ?? serverNow)-serverNow)/1000));
  const countdown=(remaining:number)=>[Math.floor(remaining/3600),Math.floor(remaining/60)%60,remaining%60].map(n=>String(n).padStart(2,'0')).join(':');
  // Use the ticking schedule for activation so a pre-start API snapshot cannot
  // leave the button disabled after opening. Keep the own-auction restriction;
  // the server validates schedule and eligibility again on submission.
  const scheduleOpen=!!data && data.status==='published' && serverNow>=data.startsAt! && serverNow<data.endsAt!;
  const canBid=!!data && scheduleOpen && data.isSeller!==true;
  const isLive=scheduleOpen;
  const {control,handleSubmit,reset}=useForm<{amount:string}>({defaultValues:{amount:''}});
  const refresh=()=>{void Promise.all([cache.invalidateQueries({queryKey:['auction']}),cache.invalidateQueries({queryKey:['auction-bids']}),cache.invalidateQueries({queryKey:['auction-list']}),cache.invalidateQueries({queryKey:['my-bids']})]);};
  const mutation=useMutation({
    mutationFn:async (value:{auctionId:string;amount:string;submission_key:string})=>cloudRequest(`/auctions/${value.auctionId}/bids`,{amount:value.amount,submission_key:value.submission_key}),
    onSuccess:()=>{setBidding(false);setSuccess(true);request.current=null;refresh();},
    onError:()=>refresh(),onSettled:()=>{inFlight.current=false;}
  });
  function submitBid(amount:string) {
    if(!data || !canBid || inFlight.current)return;
    const value=amount.trim();
    if(!request.current || request.current.auctionId!==data.id || request.current.amount!==value)request.current={auctionId:data.id,amount:value,submission_key:submissionKey()};
    inFlight.current=true;mutation.mutate(request.current);
  }
  return <SafeAreaView style={s.root}><Header title="Live auctions" onBack={()=>navigate('home')} /><ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
    {!apiUrl && <Text style={ui.empty}>Connect to the marketplace to view live auctions and place bids.</Text>}
    <ProductLoadState pending={list.isPending && !!apiUrl} error={list.isError && !list.data} retry={()=>list.refetch()} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.auctionTabs}>
    {list.data?.pages.flatMap(p=>p.items).map((a:any)=>{
      const receivedAt=list.dataUpdatedAt || now;
      const apiNow=Date.parse(a.server_time);
      const auctionNow=Number.isFinite(apiNow)?apiNow+Math.max(0,now-receivedAt):now;
      const startsAt=Date.parse(a.starts_at);
      const endsAt=Date.parse(a.ends_at);
      const live=a.status==='published'&&Number.isFinite(startsAt)&&Number.isFinite(endsAt)&&auctionNow>=startsAt&&auctionNow<endsAt;
      const scheduled=a.status==='published'&&Number.isFinite(startsAt)&&auctionNow<startsAt;
      const ended=a.status==='closed'||(Number.isFinite(endsAt)&&auctionNow>=endsAt);
      if (ended || a.status !== 'published') return null;
      const remaining=Math.max(0,Math.ceil(((live?endsAt:startsAt)-auctionNow)/1000));
      return <Pressable key={a.id} disabled={mutation.isPending} accessibilityRole="button" accessibilityLabel={`${a.name}${live?`, Live, ${countdown(remaining)} remaining`:''}`} onPress={()=>useAppStore.setState({selectedAuctionId:a.id})} accessibilityState={{selected:a.id===activeId}} style={[s.auctionLink,a.id===activeId && s.selectedAuction]}>
        <View style={s.auctionListCopy}>
          <Text style={s.tabName}>{a.name}</Text>
          {live?<View style={s.auctionStatusRow}><Text style={s.liveLabel}>Live</Text><View style={s.auctionLiveDot}/><Text style={s.liveTime}>{countdown(remaining)}</Text></View>:scheduled?<View style={s.auctionStatusRow}><Text style={s.scheduledBadge}>SCHEDULED</Text><Text style={[s.liveTime,{color:'#946200'}]}>{countdown(remaining)}</Text></View>:ended?<View style={s.auctionStatusRow}><Text style={s.closedBadge}>ENDED</Text></View>:null}
          <Text style={ui.muted}>{money(String(a.current_bid))} ? {a.bid_count} bids</Text>
        </View>
      </Pressable>;
    })}
    </ScrollView>
    {list.hasNextPage && <GradientButton title="More Auctions" loading={list.isFetchingNextPage} onPress={()=>void list.fetchNextPage()} />}
    <ProductLoadState pending={query.isPending && !!apiUrl && !!activeId} error={query.isError && !data} retry={()=>query.refetch()} />
    {!!apiUrl && !list.isPending && !list.isError && !activeId && <Text style={ui.empty}>No auctions available.</Text>}
    {data && <><WinnerClaim key={data.id} auction={data} />
      <View style={s.hero}>{data.image ? <CartProductImage uri={data.image} style={s.image} /> : <View style={s.imagePlaceholder}><Ionicons name="image-outline" size={36} color="#000000" /><Text style={ui.muted}>No photo available</Text></View>}</View>
      <View style={s.nameRow}><Text style={s.name}>{data.name}</Text><Text style={isLive?s.liveBadge:startsIn>0?s.scheduledBadge:s.closedBadge}>{isLive?'LIVE':startsIn>0?'SCHEDULED':'ENDED'}</Text></View>
      <View style={s.priceCard}>
        <View style={s.priceColumn}><Text style={s.caption}>Current bid</Text><Text style={s.current}>{money(data.currentExact ?? String(data.startingBid))}</Text><Text style={s.minimum}>Minimum next bid {money(data.minimumExact ?? '0')}</Text></View>
        <View style={s.timerColumn}><Ionicons name="time-outline" size={19} color="#000000" /><Text style={s.caption}>{startsIn>0?'Starts in':'Time left'}</Text><Text style={s.timer}>{countdown(startsIn>0?startsIn:seconds)}</Text></View>
      </View>
      {seconds===0&&<Text style={s.ended}>Auction ended</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Toggle bid history" accessibilityState={{expanded:showHistory}} onPress={()=>setShowHistory(!showHistory)} style={s.bidCountRow}><Ionicons name="hammer-outline" size={20} color={colors.navy} /><Text style={s.count}>Bids: {data.bidCount}</Text><Ionicons name={showHistory?'chevron-down':'chevron-forward'} size={20} color={colors.navy} /></Pressable>
      <View style={s.bidButton}><GradientButton square title="Place Bid" disabled={!canBid || mutation.isPending} onPress={()=>{reset({amount:data.minimumExact ?? String(data.minimum)});mutation.reset();setSuccess(false);setBidding(true);}} /></View>
      {!canBid && <Text style={ui.muted}>{serverNow>= (data.endsAt ?? Infinity)?'Bidding has ended.':startsIn>0?'Bidding opens when the auction starts.':data.isSeller?'You cannot bid on your own auction.':'Bidding is unavailable for this account or auction.'}</Text>}
      {success && <Text accessibilityRole="alert" style={s.success}>Your bid was recorded.</Text>}
      {showHistory && <><Text style={s.historyTitle}>Bid history</Text><ProductLoadState pending={history.isPending} error={history.isError && !history.data} retry={()=>history.refetch()} />
        {!history.isPending && !history.isError && bids.length===0 && <View style={s.emptyHistory}><Ionicons name="hammer-outline" size={24} color="#000000" /><Text style={s.emptyTitle}>Be the first to bid</Text><Text style={ui.muted}>New bids will appear here as they arrive.</Text></View>}
        {bids.map(bid=>{
          const bidderName=(bid.own ? profileName.trim() : '') || bid.name?.trim() || 'Bidder';
          const bidderPhoto=(bid.own ? profilePhoto : '') || bid.avatar;
          return <View key={bid.id} style={s.history}><ProfileAvatar uri={bidderPhoto} name={bidderName} size={34} /><Text style={s.bidder}>{bidderName}</Text><Text style={s.amount}>{money(String(bid.amount))}</Text></View>;
        })}
        {history.hasNextPage && <GradientButton title="More Bid History" loading={history.isFetchingNextPage} onPress={()=>void history.fetchNextPage()} />}
      </>}
    </>}
  </ScrollView>
  <Modal visible={bidding} transparent animationType="slide" onRequestClose={()=>{if(!mutation.isPending)setBidding(false);}}><KeyboardAvoidingView style={s.overlay} behavior={Platform.OS==='ios'?'padding':undefined}><View style={s.sheet}><View style={ui.row}><Text style={ui.title}>Place a bid</Text><Pressable accessibilityRole="button" accessibilityLabel="Close bid form" disabled={mutation.isPending} onPress={()=>setBidding(false)}><Ionicons name="close" size={24} color={colors.navy} /></Pressable></View><Text style={ui.muted}>Minimum bid: {money(data?.minimumExact ?? '0.00')}</Text>
    <Controller control={control} name="amount" rules={{required:'Enter your bid',validate:value=>validBidAmount(value,data?.minimumExact ?? '0') || `Enter at least ${money(data?.minimumExact ?? '0.00')}`}} render={({field:{value,onChange,onBlur},fieldState:{error}})=><View style={{marginVertical:20}}><TextInput autoFocus editable={!mutation.isPending} accessibilityLabel="Bid amount in Le" value={value} onChangeText={onChange} onBlur={onBlur} keyboardType="decimal-pad" style={s.input} />{error && <Text style={s.error}>{error.message}</Text>}</View>} />
    {mutation.error && <Text accessibilityRole="alert" style={s.error}>{mutation.error.message}</Text>}
    <Text style={[ui.muted,{marginBottom:20}]}>Your bid is recorded by the auction server. Payments remain deferred.</Text><GradientButton title="Confirm bid" loading={mutation.isPending} disabled={!canBid} onPress={()=>handleSubmit(values=>submitBid(values.amount))()} />
  </View></KeyboardAvoidingView></Modal></SafeAreaView>;
}

export function validBidAmount(value:string,minimum:string) {
  const valid=/^\d{1,14}(\.\d{1,2})?$/;
  if(!valid.test(value.trim()) || !valid.test(minimum))return false;
  const cents=(text:string)=>{const [whole,fraction='']=text.split('.');return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));};
  return cents(value.trim())>0n && cents(value.trim())>=cents(minimum);
}

function WinnerClaim({auction}:{auction:any}) {
 const {navigate,setProfileSection,setPaymentOrderId}=useAppStore();
 const cache=useQueryClient();
 const addresses=useQuery({queryKey:['addresses'],queryFn:()=>cloudRequest('/me/addresses'),enabled:!!auction.isWinner});
 const [quote,setQuote]=useState<any>(null),[key]=useState(submissionKey);
 const mutation=useMutation({mutationFn:async()=>{
  if(quote)return cloudRequest(`/auctions/${auction.id}/winner-order`,{quote_id:quote.quote_id,idempotency_key:key});
  const a=addresses.data?.find((a:any)=>a.is_default)||addresses.data?.[0];
  if(!a)throw new Error('Save a delivery address first.');
  const q=await cloudRequest(`/auctions/${auction.id}/delivery-quote`,{name:a.name,address:a.address,area:a.area,phone:a.phone});setQuote(q);return null;
 },onSuccess:(order)=>{if(order?.id){void Promise.all([cache.invalidateQueries({queryKey:['orders']}),cache.invalidateQueries({queryKey:['auction']})]);setPaymentOrderId(order.id);navigate('payment');}}});
 const openOrders=()=>{setProfileSection('My Orders');navigate('profile');};
 const payWinnerOrder=()=>{const orderId=auction.winnerOrderId||mutation.data?.id;if(orderId){setPaymentOrderId(orderId);navigate('payment');}else openOrders();};
 if(!auction.isWinner)return null;
 return <View style={{gap:12,marginBottom:20}}><Text style={ui.title}>You won this auction</Text>{auction.winnerOrderId||mutation.data?<><Text style={ui.muted}>Your winner order is ready. Review the delivery total and continue to payment.</Text><GradientButton title="Pay for Winner Order" onPress={payWinnerOrder}/><Pressable accessibilityRole="button" onPress={openOrders}><Text style={ui.muted}>View My Orders</Text></Pressable></>:<>{addresses.isPending&&<Text style={ui.muted}>Loading your saved delivery addresses...</Text>}{addresses.isError&&<Pressable accessibilityRole="button" onPress={()=>void addresses.refetch()}><Text style={ui.muted}>Could not load saved addresses. Tap to retry.</Text></Pressable>}{!addresses.isPending&&!addresses.isError&&!addresses.data?.length&&<><Text style={ui.muted}>Add and save a delivery address before requesting your winner delivery cost.</Text><AddressBook/></>}{quote&&<Text style={ui.muted}>Product: NLE {quote.subtotal} | Delivery: NLE {quote.delivery_fee} | Discount: NLE {quote.delivery_discount} | Total: NLE {quote.total}</Text>}<GradientButton title={quote?'Confirm Unpaid Winner Order':'Get Winner Delivery Cost'} loading={mutation.isPending||addresses.isPending} disabled={addresses.isPending||addresses.isError||!addresses.data?.length} onPress={()=>mutation.mutate()}/>{mutation.error&&<Text accessibilityRole="alert" style={ui.muted}>{mutation.error.message}</Text>}</>}</View>;
}
const s = StyleSheet.create({
  root:{flex:1,backgroundColor:'#FFFFFF'},
  content:{width:'100%',maxWidth:720,alignSelf:'center',paddingHorizontal:20,paddingBottom:30},
  auctionTabs:{gap:10,paddingTop:8,paddingBottom:18},
  auctionLink:{width:220,padding:14,borderWidth:1,borderColor:'#E4EAE2',borderRadius:14,backgroundColor:'#F7F9F6'},
  selectedAuction:{borderColor:'#116447',backgroundColor:'#EEF6ED'},
  tabName:{fontSize:14,fontWeight:'700',color:'#20392C'},
  imagePlaceholder:{flex:1,alignItems:'center',justifyContent:'center',gap:10},
  priceCard:{flexDirection:'row',flexWrap:'wrap',gap:18,backgroundColor:'#F2F7EF',borderRadius:16,padding:18,marginTop:18},
  priceColumn:{flex:1,minWidth:150},
  timerColumn:{gap:5,justifyContent:'center'},
  caption:{fontSize:12,color:'#647466'},
  minimum:{fontSize:11,lineHeight:17,color:'#647466',marginTop:6},
  timer:{fontSize:18,fontWeight:'700',fontVariant:['tabular-nums'],color:'#20392C'},
  historyTitle:{fontSize:18,fontWeight:'700',color:'#20392C',marginTop:24,marginBottom:12},
  emptyHistory:{padding:24,alignItems:'center',gap:8,backgroundColor:'#F7F9F6',borderRadius:16},
  emptyTitle:{fontSize:14,fontWeight:'600',color:'#20392C'},
  auctionListCopy:{gap:5},
  auctionStatusRow:{flexDirection:'row',alignItems:'center',gap:6},
  liveLabel:{fontSize:13,fontWeight:'700',color:'#d71920'},
  auctionLiveDot:{width:7,height:7,borderRadius:4,backgroundColor:'#d71920'},
  bidCountRow:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:12},
  hero: {
    width: '100%',
    aspectRatio: 1.25,
    backgroundColor: '#F0F3EE',
    borderRadius: 20,
    overflow: 'hidden'
  },
  image: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover'
  },
  name: {
    fontSize: 23,
    fontWeight: '700',
    color: colors.navy,
    flex: 1
  },
  nameRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:20},
  titleLiveRow:{flexDirection:'row',alignItems:'center',gap:4,flexShrink:0},
  liveRed:{fontSize:12,fontWeight:'800',color:'#d71920'},
  liveTime:{fontSize:12,fontWeight:'700',color:'#d71920',fontVariant:['tabular-nums']},
  ended:{fontSize:14,fontWeight:'700',color:'#697586',marginTop:7},
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 8
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 4,
    backgroundColor: '#16824e'
  },
  live: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111111',
    letterSpacing: 0.5
  },
  liveActive:{color:'#16824e'},
  liveBadge:{overflow:'hidden',borderRadius:9,backgroundColor:'#e6f6ed',color:'#16824e',fontSize:10,fontWeight:'800',paddingHorizontal:8,paddingVertical:4},
  scheduledBadge:{overflow:'hidden',borderRadius:9,backgroundColor:'#fff5df',color:'#946200',fontSize:10,fontWeight:'800',paddingHorizontal:8,paddingVertical:4},
  closedBadge:{overflow:'hidden',borderRadius:9,backgroundColor:'#eef1f4',color:'#697586',fontSize:10,fontWeight:'800',paddingHorizontal:8,paddingVertical:4},
  listTitle:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  current: {
    fontSize: 23,
    fontWeight: '700',
    color: '#20392C',
    marginTop: 7
  },
  count: {
    fontSize: 15,
    color: '#111111',
    flex: 1
  },
  bidButton: {
    marginTop: 2,
    marginBottom: 12
  },
  history: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#edf0f7'
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 18
  },
  initial: {
    width: 34,
    height: 34,
    borderRadius: 18,
    backgroundColor: '#E4F5EB',
    alignItems: 'center',
    justifyContent: 'center'
  },
  initialText: {
    fontSize: 14,
    color: colors.pink,
    fontWeight: '700'
  },
  bidder: {
    flex: 1,
    fontSize: 14,
    color: '#111111'
  },
  amount: {
    fontSize: 13,
    color: '#111111',
    fontWeight: '700'
  },
  overlay: {
    flex: 1,
    backgroundColor: '#126B463d',
    justifyContent: 'center',
    padding: 24
  },
  sheet: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 24
  },
  input: {
    height: 58,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    paddingHorizontal: 12,
    color: colors.navy,
    fontSize: 19
  },
  error: {
    fontSize: 14,
    color: '#c72b56',
    marginTop: 7,
    marginBottom: 10
  },
  success: {
    color: '#111111',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 15
  }
});
