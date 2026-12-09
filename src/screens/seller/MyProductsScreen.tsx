import { syncSellerInventory } from '../../api/loginAccount';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { cloudRequest } from '../../api/cloud';
import { editStoredProduct, useProductEditor } from '../../api/sellerProducts';
import React, { useState } from 'react';
import { View, Text, Image, Pressable, ScrollView, StyleSheet, RefreshControl } from 'react-native';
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
  const notice = useProductEditor(s => s.notice);
  const email = useAppStore(s => s.email);
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({ queryKey: ['seller-products', email], initialPageParam: 0,
    queryFn: ({ pageParam }) => cloudRequest(`/seller/products?limit=24&offset=${pageParam}`),
    getNextPageParam: page => page.offset + page.items.length < page.total ? page.offset + page.limit : undefined, staleTime: 30000 });
  const products: any[] = query.data?.pages.flatMap(page => page.items) ?? [];
  const [busy, setBusy] = useState(false), [success, setSuccess] = useState('');
  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['products'] });
    await queryClient.invalidateQueries({ queryKey: ['seller-products'] });
    await queryClient.invalidateQueries({ queryKey: ['product'] });
    await queryClient.invalidateQueries({ queryKey: ['cart-products'] });
    await syncSellerInventory(true);
  }
  const navigate = useAppStore(s => s.navigate);
  const [editing, setEditing] = useState<string | null>(null), [error, setError] = useState('');
  const { control, handleSubmit, reset } = useForm<{ price: string; stock: string }>();
  const product = products.find(p => p.id === editing);
  const addProduct = () => { useProductEditor.setState({ product: null, notice: '' }); useSellerStore.getState().setProductDraft(newProductDraft()); navigate('addProduct'); };
  return <SafeAreaView style={ui.root}>
    <SellerListHeader title="My Products" />
    <ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor="#16824e" />}>
      <View style={s.intro}>
        <View style={s.introCopy}><Text style={s.eyebrow}>INVENTORY</Text><Text style={s.heading}>Your products</Text><Text style={s.subheading}>{products.length} {products.length === 1 ? 'listing' : 'listings'} in your store</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Add product" style={({ pressed }) => [s.addButton, pressed && s.addPressed]} onPress={addProduct}><Ionicons name="add" size={20} color="white" /><Text style={s.addButtonText}>Add product</Text></Pressable>
      </View>
      <View style={s.listHeading}><Text style={s.listTitle}>All listings</Text><Pressable accessibilityRole="button" accessibilityLabel="Refresh products" onPress={refresh} style={s.refresh}><Ionicons name="refresh-outline" size={16} color="#16824e" /><Text style={s.refreshText}>Refresh</Text></Pressable></View>
      {query.isPending && <Text style={ui.empty}>Loading products...</Text>}
      {query.isError && <Pressable onPress={() => query.refetch()}><Text style={ss.error}>Could not load products. Tap to retry.</Text></Pressable>}
      {!!notice && <Text accessibilityRole="alert" style={ui.empty}>{notice}</Text>}
      {!!success && <Text accessibilityRole="alert" style={s.success}>{success}</Text>}
      {products.map(p => <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Manage ${p.name}`} onPress={() => {
        reset({ price: String(p.originalPrice ?? p.price), stock: String(p.stock) }); setError(''); setEditing(p.id);
      }} style={({ pressed }) => [s.item, pressed && s.itemPressed]}>
        <Image source={{ uri: p.images?.[0] }} style={s.image} />
        <View style={s.itemCopy}>
          <Text numberOfLines={1} style={s.name}>{p.name}</Text>
          <Text style={s.price}>{money(Number(p.price))}{Number(p.discountPercent) > 0 ? ` · ${p.discountPercent}% off` : ''}</Text>
          <View style={s.metaRow}>
            <View style={[s.statusPill, p.status === 'published' ? s.statusPublished : s.statusArchived]}><View style={[s.statusDot, p.status === 'published' ? s.dotPublished : s.dotArchived]} /><Text style={[s.statusText, p.status === 'published' ? s.statusTextPublished : s.statusTextArchived]}>{p.status}</Text></View>
            <Text style={s.stock}>Stock <Text style={s.stockCount}>{p.stock}</Text></Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={19} color="#16824e" />
      </Pressable>)}
      {!query.isPending && !query.isError && products.length === 0 && <View style={s.emptyCard}><Ionicons name="cube-outline" size={34} color="#16824e" /><Text style={s.emptyTitle}>No products yet</Text><Text style={s.emptyCopy}>Add a listing to start managing your store inventory.</Text><Pressable style={s.emptyAction} onPress={addProduct}><Text style={s.emptyActionText}>Add your first product</Text></Pressable></View>}
      {query.hasNextPage && <Pressable disabled={query.isFetchingNextPage} onPress={() => query.fetchNextPage()} style={s.loadMore}><Text style={s.loadMoreText}>{query.isFetchingNextPage ? 'Loading...' : 'Load more products'}</Text></Pressable>}
    </ScrollView>
    <SellerBottomNav />
    <SellerSheet title={product?.name || 'Manage Product'} visible={editing !== null} onClose={() => setEditing(null)}>{product && <>
      <Image source={{ uri: product.images?.[0] }} style={s.detailImage} />
      {(['price', 'stock'] as const).map(field => <Controller key={field} control={control} name={field} rules={{ required: 'This field is required', validate: v => (field === 'price' ? /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0 : /^\d+$/.test(v) && Number(v) >= 0) || 'Enter a valid amount or quantity' }} render={({ field: input, fieldState }) => <SellerInput numeric label={field === 'price' ? 'Original Price (Le)' : 'Stock Quantity'} value={input.value} onChange={input.onChange} onBlur={input.onBlur} error={fieldState.error?.message} />} />)}
      {error && <Text style={ss.error}>{error}</Text>}
      <GradientButton square title="Save Changes" loading={busy} onPress={handleSubmit(async values => { setBusy(true); setError(''); try { await editStoredProduct(product, { price: values.price, stock: Number(values.stock) }); await refresh(); setSuccess('Product changes saved.'); setEditing(null); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save product.'); } finally { setBusy(false); } })} />
      {product.status !== 'archived' && <><Pressable disabled={busy} style={s.auctionLink} onPress={() => { useProductEditor.setState({ product }); setEditing(null); navigate('addProduct'); }}><Text style={s.modalLink}>Edit all product details</Text></Pressable>
        <Pressable disabled={busy} style={s.auctionLink} onPress={async () => { setBusy(true); setError(''); try { await cloudRequest(`/seller/products/${product.id}/archive`, {}); await refresh(); setSuccess('Product archived.'); setEditing(null); } catch (e) { setError(e instanceof Error ? e.message : 'Could not archive.'); } finally { setBusy(false); } }}><Text style={s.modalLink}>Archive Listing</Text></Pressable></>}
      {product.status === 'published' && product.stock > 0 && <GradientButton title="Create Auction" onPress={() => { useSellerStore.getState().setAuctionDraft(newAuctionDraft(product.id)); setEditing(null); navigate('createAuction'); }} />}
    </>}</SellerSheet>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28 },
  intro: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 28 },
  introCopy: { flex: 1 }, eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4, color: '#16824e', marginBottom: 5 },
  heading: { fontSize: 23, fontWeight: '900', letterSpacing: -0.4, color: '#171827' }, subheading: { fontSize: 12, color: '#858b98', marginTop: 5 },
  addButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: '#16824e', paddingHorizontal: 13, height: 42, borderRadius: 13 }, addPressed: { opacity: 0.82 }, addButtonText: { fontSize: 12, fontWeight: '800', color: 'white' },
  listHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }, listTitle: { fontSize: 16, fontWeight: '800', color: '#171827' },
  refresh: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 7, paddingLeft: 10 }, refreshText: { fontSize: 12, fontWeight: '700', color: '#16824e' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#edf0f2' }, itemPressed: { backgroundColor: '#fafcfb' },
  image: { height: 76, width: 76, borderRadius: 13, backgroundColor: '#edf0f2' }, itemCopy: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontWeight: '800', color: '#171827', lineHeight: 20 }, price: { fontSize: 12, color: '#555c67', marginTop: 5, fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 9 }, statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  statusPublished: { backgroundColor: '#eaf6ee' }, statusArchived: { backgroundColor: '#f1f2f4' }, statusDot: { width: 6, height: 6, borderRadius: 3 }, dotPublished: { backgroundColor: '#16824e' }, dotArchived: { backgroundColor: '#9298a3' },
  statusText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' }, statusTextPublished: { color: '#126b46' }, statusTextArchived: { color: '#737985' }, stock: { fontSize: 11, color: '#858b98' }, stockCount: { fontWeight: '700', color: '#303642' },
  emptyCard: { alignItems: 'center', padding: 28, marginTop: 18, borderWidth: 1, borderColor: '#e8eee9', borderRadius: 18, backgroundColor: '#fbfdfb' }, emptyTitle: { fontSize: 17, fontWeight: '800', color: '#171827', marginTop: 12 }, emptyCopy: { fontSize: 12, color: '#858b98', textAlign: 'center', lineHeight: 18, marginTop: 6 },
  emptyAction: { marginTop: 16, backgroundColor: '#16824e', paddingHorizontal: 15, paddingVertical: 11, borderRadius: 11 }, emptyActionText: { color: 'white', fontSize: 12, fontWeight: '800' }, loadMore: { alignItems: 'center', paddingVertical: 16 }, loadMoreText: { fontSize: 13, color: '#16824e', fontWeight: '700' },
  success: { textAlign: 'center', color: '#16824e', fontSize: 12, padding: 8, fontWeight: '700' }, detailImage: { height: 140, width: '100%', resizeMode: 'contain', marginBottom: 20, borderRadius: 8 }, auctionLink: { paddingVertical: 20 }, modalLink: { fontSize: 13, color: '#16824e', textAlign: 'center', fontWeight: '700' }
});
