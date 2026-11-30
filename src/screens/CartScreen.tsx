import { cartSellerTotals } from '../components/cartSellerTotals';
import { CartProductImage } from '../components/CartProductImage';
import { createCartQuantityQueue } from '../components/cartQuantityQueue';
import { CartSummary } from '../components/CartSummary';
import React, { useState, useRef } from 'react';
import { useCartActions } from '../api/commerce';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Header, money, ProductLoadState, useCart } from '../components/Commerce';
import { GradientButton } from '../components/GradientButton';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
export function CartScreen() {
  const {
    navigate,
    openProduct,
    startCheckout
  } = useAppStore();
  const cart = useCart();
  const actions = useCartActions();
  const [quantityLimitMessage, setQuantityLimitMessage] = useState('');
  const [pendingQuantities, setPendingQuantities] = useState<Record<string, number>>({});
  const queue = useRef<ReturnType<typeof createCartQuantityQueue> | null>(null);
  if (!queue.current) queue.current = createCartQuantityQueue(
    value => actions.mutateAsync(value), setPendingQuantities,
    error => setQuantityLimitMessage(error instanceof Error ? error.message : 'Could not update quantity. Please try again.')
  );
  function adjustQuantity(item: typeof cart.items[number], delta: number) {
    changeQuantity(item, Math.max(0, queue.current!.quantity(item.productId, item.quantity) + delta));
  }
  function changeQuantity(item: typeof cart.items[number], quantity: number) {
    actions.reset();
    setQuantityLimitMessage('');
    if (quantity > queue.current!.quantity(item.productId, item.quantity) && quantity > item.stock) {
      setQuantityLimitMessage(`${item.product.name}: ${item.stock} available for auctions.`);
      return;
    }
    queue.current!.set(item.productId, Math.max(0, quantity));
  }
  const visibleItems = cart.items.filter(item => (pendingQuantities[item.productId] ?? item.quantity) > 0);
  const pricing = cartSellerTotals(visibleItems, pendingQuantities);
  return <SafeAreaView style={s.root}><Header title={`My Cart (${pricing.count})`} titleSize={17} onBack={() => navigate('home')} right={<Ionicons name="cart-outline" size={23} color={colors.navy} />} /><ScrollView removeClippedSubviews={false} contentContainerStyle={s.content}><ProductLoadState pending={cart.isPending && cart.items.length === 0} error={cart.isError} retry={() => cart.refetch()} />{actions.error && <Text accessibilityRole="alert" style={s.limitMessage}>{actions.error.message}</Text>}{quantityLimitMessage ? <Text accessibilityRole="alert" style={s.limitMessage}>{quantityLimitMessage}</Text> : null}
    {visibleItems.length > 0 && <Text style={s.intro}>Review your items before checkout.</Text>}
    {visibleItems.map(item => <View key={item.productId} style={s.item}><Pressable accessibilityRole="button" accessibilityLabel={`View ${item.product.name}`} onPress={() => openProduct(item.productId)}><CartProductImage uri={item.product.image} style={s.image} /></Pressable><View style={s.copy}><Text style={s.name}>{item.product.name}</Text><Text style={s.price}>{money(item.product.priceExact)}</Text><Text style={s.delivery}>Delivery fee: {money(Number.isFinite(item.product.deliveryFee) ? item.product.deliveryFee! : 0)}</Text>{!item.available && <Text style={s.limitMessage}>Unavailable or insufficient stock. Remove or reduce this item.</Text>}<View style={s.quantity}><Pressable style={({ pressed }) => [s.quantityButton, s.decreaseButton, pressed && s.quantityPressed]} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Decrease ${item.product.name} quantity`} onPress={() => adjustQuantity(item, -1)}><Ionicons name="remove" size={16} color="#B42318" /></Pressable><Text style={s.number}>{pendingQuantities[item.productId] ?? item.quantity}</Text><Pressable style={({ pressed }) => [s.quantityButton, s.increaseButton, pressed && s.quantityPressed]} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Increase ${item.product.name} quantity`} onPress={() => adjustQuantity(item, 1)}><Ionicons name="add" size={16} color="#147A45" /></Pressable></View></View><Pressable style={s.removeButton} accessibilityRole="button" accessibilityLabel={`Remove one ${item.product.name}`} hitSlop={10} onPress={() => adjustQuantity(item, -1)}><Ionicons name="trash-outline" size={18} color="#dc2626" /></Pressable></View>)}
    {!cart.isPending && !cart.isError && visibleItems.length === 0 && <View style={s.emptyState}><View style={s.emptyIcon}><Ionicons name="bag-handle-outline" size={40} color="#16824E" /></View><Text style={s.emptyTitle}>Your cart is empty.</Text><Text style={s.emptyCopy}>Find something you love and add it here.</Text><View style={s.emptyAction}><GradientButton title="Explore products" onPress={() => navigate('search')} /></View></View>}
    {visibleItems.length > 0 && !cart.isPending && !cart.isError && <View style={s.summaryCard}><Text style={s.summaryTitle}>Order summary</Text><CartSummary compact sellerFees pricing={pricing} /></View>}
  </ScrollView>{visibleItems.length > 0 && !cart.isError && !cart.isPending && <View style={s.footer}><View style={s.checkoutButton}><GradientButton square title="Proceed to Checkout" dimWhenDisabled={false} disabled={actions.isPending || Object.keys(pendingQuantities).length > 0} onPress={() => startCheckout()} /></View></View>}</SafeAreaView>;
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  intro: { fontSize: 13, lineHeight: 20, color: '#667085', marginBottom: 18 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderWidth: 1, borderColor: '#E8ECF0', borderRadius: 16, marginBottom: 12, backgroundColor: '#FFFFFF' },
  footer: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 12, alignItems: 'center', borderTopWidth: 1, borderTopColor: '#EDF0F4', backgroundColor: '#FFFFFF' },
  checkoutButton: { width: '100%' },
  limitMessage: { color: '#A43128', backgroundColor: '#FFF0ED', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, fontSize: 12, lineHeight: 18, marginBottom: 10 },
  image: { width: 64, height: 76, borderRadius: 10, backgroundColor: '#F3F5F7', resizeMode: 'cover' },
  copy: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, lineHeight: 20, color: '#111111', fontWeight: '600' },
  price: { fontSize: 15, fontWeight: '700', color: colors.navy, marginTop: 6 },
  delivery: { fontSize: 11, lineHeight: 17, color: '#667085', marginTop: 4 },
  quantity: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, alignSelf: 'flex-start' },
  quantityButton: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#F1F3F5', alignItems: 'center', justifyContent: 'center' },
  decreaseButton: { backgroundColor: '#FEECE9', borderWidth: 1, borderColor: '#F7CDC6' },
  increaseButton: { backgroundColor: '#E8F6ED', borderWidth: 1, borderColor: '#BFE4CD' },
  quantityPressed: { opacity: 0.7 },
  number: { color: colors.navy, fontSize: 13, fontWeight: '600', minWidth: 20, textAlign: 'center' },
  removeButton: { width: 28, height: 32, alignItems: 'center', justifyContent: 'center' },
  summaryCard: { marginTop: 8, padding: 18, borderRadius: 16, backgroundColor: '#F5F7F8' },
  summaryTitle: { fontSize: 16, fontWeight: '700', color: '#111111' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  emptyIcon: { width: 88, height: 88, borderRadius: 44, backgroundColor: '#F0F8F3', alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: colors.navy, textAlign: 'center' },
  emptyCopy: { fontSize: 14, lineHeight: 21, color: '#667085', textAlign: 'center', marginTop: 10 },
  emptyAction: { width: '100%', maxWidth: 280, marginTop: 28 }
});
