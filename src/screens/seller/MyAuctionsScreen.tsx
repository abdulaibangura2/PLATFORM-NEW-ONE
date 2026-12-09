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
  return <SafeAreaView style={ui.root}><SellerListHeader title="My Auctions" /><ScrollView contentContainerStyle={s.content}><ProductLoadState pending={query.isPending&&!!apiUrl} error={query.isError} retry={()=>query.refetch()}/>{[...liveAuctions].sort((a, b) => Number(a.id.startsWith('demo-')) - Number(b.id.startsWith('demo-')) || (a.id.startsWith('demo-') ? 0 : b.startsAt - a.startsAt)).map(a => {
        const p = products.find(item => item.id === a.productId),
          state = sellerAuctionState(a, now);
        return <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={`${p?.name || a.name || 'Auction'}, ${state.label}`} onPress={() => setSelected(a.id)} style={s.item}><AuctionImage uri={a.image} fallbackUri={p?.images[0]} style={s.image} /><View style={{
            flex: 1
          }}><Text style={s.name}>{p?.name || a.name || 'Product unavailable'}</Text><Text style={s.price}>{money(a.startingPrice)}</Text><Text style={[s.time, (state.status === 'Ended' || a.endsAt - now <= 2 * 86400000) && {
              color: '#111111'
            }]}>{state.label}</Text></View><Ionicons name="chevron-forward" size={18} color="#61C78E" /></Pressable>;
      })}{query.hasNextPage&&<GradientButton title="More Auctions" loading={query.isFetchingNextPage} onPress={()=>void query.fetchNextPage()}/>}{liveAuctions.length === 0 && (!apiUrl || !query.isPending) && !query.isError && <Text style={ui.empty}>No auctions yet.</Text>}</ScrollView><SellerBottomNav />
 <SellerSheet title={product?.name || auction?.name || 'Auction details'} visible={selected !== null} onClose={() => setSelected(null)}>{auction && <><AuctionImage uri={auction.image} fallbackUri={product?.images[0]} resizeMode="contain" style={s.detailImage} /><Text style={s.detail}>{sellerAuctionState(auction, now).status}</Text><Text style={s.detail}>Starting bid: {money(auction.startingPrice)}</Text><Text style={s.detail}>Minimum increment: {money(auction.increment)}</Text><Text style={s.note}>Starts: {new Date(auction.startsAt).toLocaleString()}</Text><Text style={s.note}>Ends: {new Date(auction.endsAt).toLocaleString()}</Text><Text style={s.note}>Auction schedule and bids are stored on the server.</Text>{apiUrl&&auction.status==='published'&&auction.startsAt>Date.now()&&<><GradientButton square title="Start Auction Now" loading={startNow.isPending} onPress={()=>startNow.mutate(auction.id)}/>{startNow.error&&<Text accessibilityRole="alert" style={s.note}>{startNow.error.message}</Text>}</>}{product && !product.archived && product.stock > 0 && <GradientButton square title="Create Another Auction" onPress={() => {
          setAuctionDraft(newAuctionDraft(product.id));
          setSelected(null);
          navigate('createAuction');
        }} />}</>}</SellerSheet>
 </SafeAreaView>;
}
const s = StyleSheet.create({
  content: {
    paddingHorizontal: 22,
    paddingBottom: 18
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 14,
    marginBottom: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#edf0f8'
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
    fontSize: 13,
    color: '#111111',
    marginTop: 5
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
