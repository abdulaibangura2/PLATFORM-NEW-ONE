import { AuctionImage } from '../../components/AuctionImage';
import {apiUrl,cloudRequest} from '../../api/cloud';
import {useInfiniteQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {loadSellerAuctions} from '../../api/platform';
import {ProductLoadState} from '../../components/Commerce';
import React, { useState, useEffect } from 'react';
import { View, Text, Image, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSellerStore, newAuctionDraft } from '../../store/useSellerStore';
import { useAppStore } from '../../store/useAppStore';
import { sellerAuctionState, activeSellerAuctions } from '../../api/seller';
import { money, ui } from '../../components/Commerce';
import { SellerListHeader, SellerBottomNav } from '../../components/SellerNavigation';
import { SellerSheet } from '../../components/SellerUI';
import { GradientButton } from '../../components/GradientButton';
export function MyAuctionsScreen() {
  const {
    auctions,
    products,
    setAuctionDraft
  } = useSellerStore();
  const navigate = useAppStore(s => s.navigate);
  const cache=useQueryClient();
  const startNow=useMutation({mutationFn:(id:string)=>cloudRequest(`/seller/auctions/${id}/start-now`,{}),onSuccess:()=>cache.invalidateQueries({queryKey:['seller-auction-pages']})});
  const [now, setNow] = useState(Date.now()),
    [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const query=useInfiniteQuery({queryKey:['seller-auction-pages'],initialPageParam:0,queryFn:({pageParam})=>cloudRequest(`/seller/auctions?limit=24&offset=${pageParam}`),getNextPageParam:(p,pages)=>p.items.length===24?pages.length*24:undefined,enabled:!!apiUrl,staleTime:30_000});
  const liveAuctions = apiUrl?(query.data?.pages.flatMap(p=>p.items)||[]).map((a:any)=>({id:a.id,productId:a.product_id,startingPrice:Number(a.starting_price),increment:Number(a.increment),startsAt:Date.parse(a.starts_at),endsAt:Date.parse(a.ends_at),status:a.status,name:a.name,image:a.image})):activeSellerAuctions(products, auctions, now);
  const auction = liveAuctions.find(a => a.id === selected),
    product = products.find(p => p.id === auction?.productId);
  return <SafeAreaView style={[ui.root,{backgroundColor:'#F5F8F6'}]}><SellerListHeader title="My Auctions" /><ScrollView contentContainerStyle={s.content}><View style={s.intro}><Text style={s.eyebrow}>AUCTION MANAGEMENT</Text><Text style={s.introTitle}>Your auctions, at a glance</Text><Text style={s.subtitle}>Track schedules and review your auction listings.</Text></View><ProductLoadState pending={query.isPending&&!!apiUrl} error={query.isError} retry={()=>query.refetch()}/>{[...liveAuctions].sort((a, b) => Number(a.id.startsWith('demo-')) - Number(b.id.startsWith('demo-')) || (a.id.startsWith('demo-') ? 0 : b.startsAt - a.startsAt)).map(a => {
        const p = products.find(item => item.id === a.productId),
          state = sellerAuctionState(a, now);
        return <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={`${p?.name || a.name || 'Auction'}, ${state.label}`} onPress={() => setSelected(a.id)} style={({pressed})=>[s.item,pressed&&{opacity:.8}]}><View style={s.itemTop}><AuctionImage uri={a.image} fallbackUri={p?.images[0]} style={s.image} /><View style={{flex:1,minWidth:0,gap:7}}><Text style={s.name} numberOfLines={2}>{p?.name || a.name || 'Product unavailable'}</Text><Text style={s.priceLabel}>Starting bid</Text><Text style={s.price}>{money(a.startingPrice)}</Text></View><Ionicons name="chevron-forward" size={19} color="#698373" /></View><View style={s.itemFooter}><Text style={[s.statusBadge,state.status==='Active'&&s.activeBadge,state.status==='Scheduled'&&s.scheduledBadge,a.status==='cancelled'&&s.cancelledBadge]}>{a.status==='cancelled'?'Cancelled':a.status==='hidden'?'Hidden':state.status}</Text><View style={s.schedule}><Ionicons name="time-outline" size={14} color="#728176"/><Text style={s.scheduleText}>{state.status==='Ended'?`${a.status==='cancelled'?'Scheduled end':'Ended'} · ${new Date(a.endsAt).toLocaleDateString()}`:state.label}</Text></View></View></Pressable>;
      })}{query.hasNextPage&&<GradientButton title="More Auctions" loading={query.isFetchingNextPage} onPress={()=>void query.fetchNextPage()}/>}{liveAuctions.length === 0 && (!apiUrl || !query.isPending) && !query.isError && <Text style={ui.empty}>No auctions yet.</Text>}</ScrollView><SellerBottomNav />
 <SellerSheet title={product?.name || auction?.name || 'Auction details'} visible={selected !== null} onClose={() => setSelected(null)}>{auction && <><AuctionImage uri={auction.image} fallbackUri={product?.images[0]} resizeMode="contain" style={s.detailImage} /><Text style={s.detail}>{sellerAuctionState(auction, now).status}</Text><Text style={s.detail}>Starting bid: {money(auction.startingPrice)}</Text><Text style={s.detail}>Minimum increment: {money(auction.increment)}</Text><Text style={s.note}>Starts: {new Date(auction.startsAt).toLocaleString()}</Text><Text style={s.note}>Ends: {new Date(auction.endsAt).toLocaleString()}</Text><Text style={s.note}>Auction schedule and bids are stored on the server.</Text>{apiUrl&&auction.status==='published'&&auction.startsAt>Date.now()&&<><GradientButton square title="Start Auction Now" loading={startNow.isPending} onPress={()=>startNow.mutate(auction.id)}/>{startNow.error&&<Text accessibilityRole="alert" style={s.note}>{startNow.error.message}</Text>}</>}{product && !product.archived && product.stock > 0 && <GradientButton square title="Create Another Auction" onPress={() => {
          setAuctionDraft(newAuctionDraft(product.id));
          setSelected(null);
          navigate('createAuction');
        }} />}</>}</SellerSheet>
 </SafeAreaView>;
}
const s = StyleSheet.create({
  intro:{paddingVertical:20,gap:7},
  eyebrow:{fontSize:10,fontWeight:'700',letterSpacing:1.4,color:'#527461'},
  introTitle:{fontSize:23,fontWeight:'700',color:'#20392C'},
  subtitle:{fontSize:13,lineHeight:20,color:'#6B8073'},
  itemTop:{flexDirection:'row',alignItems:'center',gap:14},
  itemFooter:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',borderTopWidth:1,borderTopColor:'#EDF2EE',paddingTop:12,marginTop:14},
  statusBadge:{fontSize:11,fontWeight:'600',paddingHorizontal:10,paddingVertical:6,borderRadius:8,backgroundColor:'#EFF2F5',color:'#576779'},
  activeBadge:{backgroundColor:'#E6F4EB',color:'#197246'},
  scheduledBadge:{backgroundColor:'#FFF4DE',color:'#8B641D'},
  cancelledBadge:{backgroundColor:'#FCEEEB',color:'#A14F43'},
  schedule:{flexDirection:'row',alignItems:'center',gap:5,flexShrink:1},
  scheduleText:{fontSize:11,color:'#728176',flexShrink:1},
  priceLabel:{fontSize:11,color:'#728176'},
  content: {
    width:'100%',maxWidth:760,alignSelf:'center',
    paddingHorizontal: 22,
    paddingBottom: 18
  },
  item: {
    padding: 16,
    marginBottom: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E1E9E3'
  },
  image: {
    height: 82,
    width: 82,
    borderRadius: 12,
    backgroundColor: '#edf0f7'
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
    lineHeight: 21
  },
  price: {
    fontSize: 18,
    fontWeight:'700',
    color: '#20392C'
  },
  time: {
    fontSize: 14,
    color: '#111111',
    marginTop: 5
  },
  detailImage: {
    height: 145,
    width: '100%',
    resizeMode: 'contain',
    marginBottom: 20
  },
  detail: {
    fontSize: 14,
    color: '#111111',
    marginBottom: 15
  },
  note: {
    fontSize: 12,
    color: '#111111',
    lineHeight: 20,
    marginBottom: 17
  }
});
