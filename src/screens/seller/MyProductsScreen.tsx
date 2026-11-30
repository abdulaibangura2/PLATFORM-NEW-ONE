import { syncSellerInventory } from '../../api/loginAccount';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { cloudRequest } from '../../api/cloud';
import { editStoredProduct, useProductEditor } from '../../api/sellerProducts';
import React, { useState } from 'react';
import { View, Text, Image, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Controller, useForm } from 'react-hook-form';
import { useSellerStore, newProductDraft, newAuctionDraft } from '../../store/useSellerStore';
import { useAppStore } from '../../store/useAppStore';
import { money, ui } from '../../components/Commerce';
import { SellerListHeader, SellerBottomNav } from '../../components/SellerNavigation';
import { SellerSheet, SellerInput, ss } from '../../components/SellerUI';
import { GradientButton } from '../../components/GradientButton';
export function MyProductsScreen() {
  const notice = useProductEditor(s=>s.notice);
  const email = useAppStore(s=>s.email);
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({queryKey:['seller-products',email],initialPageParam:0,
    queryFn:({pageParam})=>cloudRequest(`/seller/products?limit=24&offset=${pageParam}`),
    getNextPageParam:page=>page.offset+page.items.length<page.total?page.offset+page.limit:undefined,staleTime:30000});
  const products: any[] = query.data?.pages.flatMap(page=>page.items) ?? [];
  const [busy,setBusy]=useState(false), [success,setSuccess]=useState('');
  async function refresh() {
    await queryClient.invalidateQueries({queryKey:['products']});
    await queryClient.invalidateQueries({queryKey:['seller-products']});
    await queryClient.invalidateQueries({queryKey:['product']});
    await queryClient.invalidateQueries({queryKey:['cart-products']});
    await syncSellerInventory(true);
  }
  const navigate = useAppStore(s => s.navigate);
  const [editing, setEditing] = useState<string | null>(null),
    [error, setError] = useState('');
  const {
    control,
    handleSubmit,
    reset
  } = useForm<{
    price: string;
    stock: string;
  }>();
  const product = products.find(p => p.id === editing);
  return <SafeAreaView style={ui.root}><SellerListHeader title="My Products" /><ScrollView contentContainerStyle={s.content}>
 <Pressable onPress={()=>{useProductEditor.setState({product:null,notice:''});useSellerStore.getState().setProductDraft(newProductDraft());navigate('addProduct');}}><Text style={s.linkText}>Add Product</Text></Pressable>
 {query.isPending && <Text style={ui.empty}>Loading products...</Text>}
 {query.isError && <Pressable onPress={()=>query.refetch()}><Text style={ss.error}>Could not load products. Tap to retry.</Text></Pressable>}
 {!!notice && <Text accessibilityRole="alert" style={ui.empty}>{notice}</Text>}
 {!!success && <Text accessibilityRole="alert" style={ui.empty}>{success}</Text>}
 <Pressable onPress={()=>query.refetch()}><Text style={s.linkText}>Refresh products</Text></Pressable>{products.map(p => <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Manage ${p.name}`} onPress={() => {
        reset({
          price: String(p.originalPrice ?? p.price),
          stock: String(p.stock)
        });
        setError('');
        setEditing(p.id);
        }} style={s.item}><Image source={{
          uri: p.images[0]
        }} style={s.image} /><View style={{
          flex: 1
        }}><Text style={s.name}>{p.name}</Text><Text style={s.price}>{money(Number(p.price))}{Number(p.discountPercent)>0 ? ` · ${p.discountPercent}% off` : ""}</Text><Text style={[s.active, p.stock === 0 && {
            color: '#111111'
          }]}>{p.status} | Stock: {p.stock}</Text></View><Ionicons name="chevron-forward" size={18} color="#61C78E" /></Pressable>)}{!query.isPending && !query.isError && products.length === 0 && <Text style={ui.empty}>No products yet. Add your first product to get started.</Text>}{query.hasNextPage && <Pressable disabled={query.isFetchingNextPage} onPress={()=>query.fetchNextPage()}><Text style={ui.empty}>{query.isFetchingNextPage?'Loading...':'Load more'}</Text></Pressable>}</ScrollView><SellerBottomNav />
 <SellerSheet title={product?.name || 'Manage Product'} visible={editing !== null} onClose={() => setEditing(null)}>{product && <><Image source={{
          uri: product.images[0]
        }} style={s.detailImage} />{(['price', 'stock'] as const).map(field => <Controller key={field} control={control} name={field} rules={{
          required: 'This field is required',
          validate: v => (field === 'price' ? /^\d+(\.\d{1,2})?$/.test(v) && Number(v)>0 : /^\d+$/.test(v) && Number(v)>=0) || 'Enter a valid amount or quantity'
        }} render={({
          field: input,
          fieldState
        }) => <SellerInput numeric label={field === 'price' ? 'Original Price (Le)' : 'Stock Quantity'} value={input.value} onChange={input.onChange} onBlur={input.onBlur} error={fieldState.error?.message} />} />)}{error && <Text style={ss.error}>{error}</Text>}<GradientButton square title="Save Changes" loading={busy} onPress={handleSubmit(async values => {
          setBusy(true);setError('');
          try {await editStoredProduct(product,{price:values.price,stock:Number(values.stock)});await refresh();setSuccess('Product changes saved.');setEditing(null);}
          catch(e){setError(e instanceof Error?e.message:'Could not save product.');}finally{setBusy(false);}
        })} />{product.status !== 'archived' && <><Pressable disabled={busy} style={s.auctionLink} onPress={()=>{useProductEditor.setState({product});setEditing(null);navigate('addProduct');}}><Text style={s.linkText}>Edit all product details</Text></Pressable>
        <Pressable disabled={busy} style={s.auctionLink} onPress={async()=>{
          setBusy(true);setError('');try{await cloudRequest(`/seller/products/${product.id}/archive`,{});await refresh();setSuccess('Product archived.');setEditing(null);}catch(e){setError(e instanceof Error?e.message:'Could not archive.');}finally{setBusy(false);}
        }}><Text style={s.linkText}>Archive Listing</Text></Pressable></>}
        {product.status==='published'&&product.stock>0&&<GradientButton title='Create Auction' onPress={()=>{useSellerStore.getState().setAuctionDraft(newAuctionDraft(product.id));setEditing(null);navigate('createAuction');}}/>}</>}</SellerSheet>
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
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#edf0f8'
  },
  image: {
    height: 73,
    width: 69,
    borderRadius: 5,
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
  active: {
    fontSize: 13,
    color: '#111111',
    marginTop: 6
  },
  detailImage: {
    height: 140,
    width: '100%',
    resizeMode: 'contain',
    marginBottom: 20,
    borderRadius: 8
  },
  auctionLink: {
    paddingVertical: 20
  },
  linkText: {
    fontSize: 13,
    color: '#111111',
    textAlign: 'center',
    fontWeight: '700'
  }
});
