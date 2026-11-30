import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { findProductPreview } from '../api/productPreview';
import { getFreshCatalog, useCatalogStore } from '../store/useCatalogStore';
import { CartProductImage } from '../components/CartProductImage';
import { Inbox } from '../components/PlatformPanels';
import { SellerSheet } from '../components/SellerUI';
import { useCartActions } from '../api/commerce';
import { ProductLoadState, useCart } from '../components/Commerce';
import { cloudRequest } from '../api/cloud';
import { normalizeProduct } from '../api/products';
import { useAppStore } from '../store/useAppStore';

const green = '#116447';
const currency = (value: number) => `NLE ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function ProductDetailsScreen() {
  const { selectedProductId, productOrigin, navigate, favorites, toggleFavorite, quantityLimitMessage, startCheckout } = useAppStore();
  const actions = useCartActions();
  const cart = useCart();
  const email = useAppStore(s => s.email);
  const cache = useQueryClient();
  const catalogProducts = useCatalogStore(s => s.products);
  const catalogCachedAt = useCatalogStore(s => s.cachedAt);
  const preview = findProductPreview(cache, email, selectedProductId, getFreshCatalog(catalogProducts, catalogCachedAt));
  const query = useQuery({
    placeholderData: preview ? normalizeProduct(preview) : undefined,
    queryKey: ['product', email, selectedProductId],
    queryFn: async () => normalizeProduct(await cloudRequest(`/products/${selectedProductId}`)),
    staleTime: 30000
  });
  const product = query.data;
  const [imageIndex, setImageIndex] = useState(0);
  const [pendingAction, setPendingAction] = useState<'cart' | 'buy' | null>(null);
  const inFlight = useRef(false);
  const checkoutRequested = useRef(false);
  const [added, setAdded] = useState(false);
  const [enquiry, setEnquiry] = useState(false);
  useEffect(() => { setImageIndex(0); setAdded(false); setEnquiry(false); }, [selectedProductId]);
  const favorite = favorites.includes(selectedProductId);
  const variants = product ? [...new Set((product.images?.length ? product.images : [product.image]).filter(Boolean))] : [];
  const activeImage = Math.min(imageIndex, Math.max(variants.length - 1, 0));
  const discounted = product?.originalPrice != null && product.originalPrice > product.amount;
  const soldOut = product?.stock != null && product.stock <= 0;
  const disabled = actions.isPending || soldOut;
  const buyDisabled = soldOut || pendingAction === 'buy';

  function addToCart() {
    if (!product || disabled || inFlight.current) return;
    inFlight.current = true;
    checkoutRequested.current = false;
    setPendingAction('cart');
    setAdded(false);
    actions.mutate({ productId: product.id, quantity: 1, add: true, product }, {
      onSuccess: () => {
        if (checkoutRequested.current) startCheckout(product.id);
        else setAdded(true);
      },
      onSettled: () => { inFlight.current = false; checkoutRequested.current = false; setPendingAction(null); }
    });
  }
  function buyNow() {
    if (!product || buyDisabled) return;
    setAdded(false);
    // Reuse the pending addition; never checkout an unconfirmed optimistic item.
    if (inFlight.current) {
      checkoutRequested.current = true;
      setPendingAction('buy');
      return;
    }
    if (cart.items.some(i => i.productId === product.id)) startCheckout(product.id);
    else {
      inFlight.current = true;
      setPendingAction('buy');
      actions.mutate({ productId: product.id, quantity: 1, add: true }, {
        onSuccess: () => startCheckout(product.id),
        onSettled: () => { inFlight.current = false; setPendingAction(null); }
      });
    }
  }

  return <SafeAreaView style={s.root}>
    <View style={s.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigate(productOrigin)} style={s.iconButton}>
        <Ionicons name="arrow-back" size={22} color="#182B24" />
      </Pressable>
      <Text style={s.headerTitle}>Product details</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open cart, ${cart.count} items`} onPress={() => navigate('cart')} style={s.iconButton}>
        <Ionicons name="bag-outline" size={22} color="#182B24" />
        {cart.count > 0 && <View style={s.cartBadge}><Text style={s.cartCount}>{cart.count > 99 ? '99+' : cart.count}</Text></View>}
      </Pressable>
    </View>
    <ProductLoadState pending={query.isPending && !product} error={query.isError} retry={() => query.refetch()} />
    {product ? <>
      <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.mainImage}>
          {variants.length ? <CartProductImage uri={variants[activeImage]} style={s.image} /> : <View style={s.placeholder}><Ionicons name="image-outline" size={40} color="#7B8A82" /><Text style={s.muted}>No photo available</Text></View>}
          <Pressable accessibilityRole="button" accessibilityLabel={favorite ? 'Remove from favorites' : 'Add to favorites'} accessibilityState={{ selected: favorite }} onPress={() => toggleFavorite(selectedProductId)} style={s.favorite}>
            <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={23} color={green} />
          </Pressable>
          {variants.length > 1 && <View style={s.imageCount}><Ionicons name="images-outline" size={13} color="white" /><Text style={s.imageCountText}>{activeImage + 1} / {variants.length}</Text></View>}
        </View>
        {variants.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.thumbnails}>
          {variants.map((uri, i) => <Pressable key={uri} accessibilityRole="button" accessibilityLabel={`View product image ${i + 1}`} accessibilityState={{ selected: activeImage === i }} onPress={() => setImageIndex(i)} style={[s.thumb, activeImage === i && s.activeThumb]}>
            <CartProductImage uri={uri} style={s.image} />
          </Pressable>)}
        </ScrollView>}

        <View style={s.section}>
          <View style={s.tags}>{product.category ? <Text style={s.category}>{product.category}</Text> : null}{product.condition ? <Text style={s.condition}>{product.condition}</Text> : null}</View>
          <Text accessibilityRole="header" style={s.name}>{product.name}</Text>
          {product.location ? <View style={s.location}><Ionicons name="location-outline" size={15} color="#6B7972" /><Text style={s.muted}>{product.location}</Text></View> : null}
          <View style={s.priceRow}><Text style={s.price}>{product.price}</Text>{discounted && <Text style={s.discount}>{Math.round((1 - product.amount / product.originalPrice!) * 100)}% off</Text>}</View>
          {discounted && <Text style={s.originalPrice}>{currency(product.originalPrice!)}</Text>}
          {soldOut && <Text style={s.error}>Currently out of stock</Text>}
        </View>

        <View style={s.sellerCard}>
          <View style={s.avatar}><Ionicons name="storefront-outline" size={22} color={green} /></View>
          <View style={s.sellerInfo}><Text style={s.sellerLabel}>Sold by</Text><Text style={s.sellerName}>{product.sellerName || 'Seller'}</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Ask seller about this product" onPress={() => setEnquiry(true)} style={s.askButton}><Ionicons name="chatbubble-ellipses-outline" size={17} color={green} /><Text style={s.askText}>Ask seller</Text></Pressable>
        </View>

        <View style={s.details}>
          <Text accessibilityRole="header" style={s.sectionTitle}>Product details</Text>
          {[
            ['Product', product.name],
            ...(product.condition ? [['Condition', product.condition]] : []),
            ...(product.brand ? [['Brand', product.brand]] : []),
            ...(product.category ? [['Category', product.category]] : []),
            ...(Number.isFinite(product.deliveryFee) && product.deliveryFee! >= 0 ? [['Delivery fee', currency(product.deliveryFee!)]] : [])
          ].map(([label, value]) => <View key={label} style={s.spec}><Text style={s.specLabel}>{label}</Text><Text style={s.specValue}>{value}</Text></View>)}
        </View>
        <View style={s.description}><Text accessibilityRole="header" style={s.sectionTitle}>About this item</Text><Text style={s.descriptionText}>{product.description?.trim() || 'Contact the seller for more information about this item.'}</Text></View>
        {product.listing_type === 'auction' && <Pressable accessibilityRole="button" onPress={() => navigate('auction')} style={s.auction}><Text style={s.askText}>Join live auction</Text><Ionicons name="arrow-forward" size={18} color={green} /></Pressable>}
      </ScrollView>
      <View style={s.footer}>
        {actions.error && <Text accessibilityRole="alert" style={s.error}>{actions.error.message}</Text>}
        {quantityLimitMessage !== '' && <Text accessibilityRole="alert" style={s.error}>{quantityLimitMessage}</Text>}
        {added && <Pressable accessibilityRole="button" onPress={() => navigate('cart')}><Text accessibilityLiveRegion="polite" style={s.added}>Added to cart · View cart</Text></Pressable>}
        <View style={s.buttons}>
          <Pressable accessibilityRole="button" accessibilityLabel="Add to Cart" accessibilityState={{ disabled, busy: actions.isPending && pendingAction === 'cart' }} disabled={disabled} onPress={addToCart} style={({ pressed }) => [s.actionButton, s.cartButton, (disabled || pressed) && s.dimmed]}>
            {actions.isPending && pendingAction === 'cart' ? <ActivityIndicator color={green} /> : <Text style={s.cartText}>Add to Cart</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Buy Now" accessibilityState={{ disabled: buyDisabled, busy: actions.isPending && pendingAction === 'buy' }} disabled={buyDisabled} onPress={buyNow} style={({ pressed }) => [s.actionButton, s.buyButton, (buyDisabled || pressed) && s.dimmed]}>
            {actions.isPending && pendingAction === 'buy' ? <ActivityIndicator color="white" /> : <Text style={s.buyText}>{soldOut ? 'Out of stock' : 'Buy Now'}</Text>}
          </Pressable>
        </View>
      </View>
      <SellerSheet title="Product enquiry" visible={enquiry} onClose={() => setEnquiry(false)}><Inbox productId={product.id} recipientName={product.sellerName} /></SellerSheet>
    </> : !query.isPending && !query.isError && <Text style={s.empty}>Product unavailable.</Text>}
  </SafeAreaView>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  header: { width: '100%', maxWidth: 720, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  headerTitle: { fontSize: 16, fontWeight: '600', color: '#182B24' },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F7F5' },
  cartBadge: { position: 'absolute', right: -2, top: -2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: green, alignItems: 'center', justifyContent: 'center' },
  cartCount: { color: 'white', fontSize: 10, fontWeight: '700' },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28 },
  mainImage: { width: '100%', aspectRatio: 1.08, borderRadius: 22, overflow: 'hidden', backgroundColor: '#F0F3EF' },
  image: { width: '100%', height: '100%', resizeMode: 'cover' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  favorite: { position: 'absolute', right: 14, top: 14, width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  imageCount: { position: 'absolute', right: 14, bottom: 14, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 7, backgroundColor: '#182B24CC' },
  imageCountText: { color: 'white', fontSize: 12, fontWeight: '600' },
  thumbnails: { gap: 10, paddingTop: 12, paddingBottom: 2 },
  thumb: { width: 60, height: 60, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: '#E6EBE7', backgroundColor: '#F0F3EF' },
  activeThumb: { borderColor: green },
  section: { paddingTop: 22, paddingBottom: 22 },
  tags: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 9 },
  category: { color: green, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  condition: { color: '#54645B', backgroundColor: '#F1F4F1', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, fontSize: 11, fontWeight: '600' },
  name: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3, color: '#182B24' },
  location: { flexDirection: 'row', gap: 4, alignItems: 'center', marginTop: 8 },
  muted: { color: '#6B7972', fontSize: 13 },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 18 },
  price: { color: '#182B24', fontSize: 23, fontWeight: '700', letterSpacing: -0.3 },
  discount: { backgroundColor: '#E9F5ED', color: green, fontSize: 12, fontWeight: '700', paddingVertical: 5, paddingHorizontal: 9, borderRadius: 6 },
  originalPrice: { color: '#839087', textDecorationLine: 'line-through', fontSize: 14, marginTop: 4 },
  sellerCard: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 14, backgroundColor: '#F5F8F5', borderWidth: 1, borderColor: '#E7EEE7', borderRadius: 16, marginBottom: 26 },
  avatar: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#E5EEE5', alignItems: 'center', justifyContent: 'center' },
  sellerInfo: { flex: 1, minWidth: 70 },
  sellerLabel: { fontSize: 11, color: '#6B7972', marginBottom: 3 },
  sellerName: { fontSize: 14, fontWeight: '700', color: '#182B24' },
  askButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: '#CDDDCF', backgroundColor: 'white' },
  askText: { color: green, fontSize: 13, fontWeight: '700' },
  details: { marginBottom: 24 },
  sectionTitle: { color: '#182B24', fontSize: 18, fontWeight: '700', marginBottom: 12 },
  spec: { flexDirection: 'row', gap: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#EDF0EC' },
  specLabel: { width: '32%', color: '#6B7972', fontSize: 13, lineHeight: 20 },
  specValue: { flex: 1, color: '#263A2E', fontSize: 13, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
  description: { marginBottom: 8 },
  descriptionText: { fontSize: 14, lineHeight: 23, color: '#647169' },
  auction: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 16 },
  footer: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12, borderTopWidth: 1, borderTopColor: '#E9EEE9', backgroundColor: 'white' },
  buttons: { flexDirection: 'row', gap: 12 },
  actionButton: { flex: 1, minHeight: 52, paddingVertical: 14, paddingHorizontal: 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  cartButton: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: green },
  buyButton: { backgroundColor: green },
  cartText: { color: green, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  buyText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', textAlign: 'center' },
  dimmed: { opacity: 0.55 },
  error: { color: '#A43128', fontSize: 13, marginBottom: 8 },
  added: { color: green, fontSize: 13, textAlign: 'center', paddingVertical: 10 },
  empty: { textAlign: 'center', color: '#6B7972', padding: 30 }
});
