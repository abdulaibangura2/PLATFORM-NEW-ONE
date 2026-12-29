import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useOrders } from '../api/commerce';
import { cloudRequest } from '../api/cloud';
import { decimalMoney } from '../api/money';
import { useAppStore } from '../store/useAppStore';
import { GradientButton } from './GradientButton';
import { ReceiptViewer } from './ReceiptViewer';
import { Inbox, DisputePanel } from './PlatformPanels';

type Item = { product_id: string; quantity: number; unit_price: string; subtotal: string; product: { name: string } };
type Seller = { seller_id: string; seller_name: string; status: string; delivery_fee: string; delivery_discount: string; items: Item[] };
type Order = { charge_total?: string; payment_details?: { platform_fee?: string; collection_fee?: string; payout_fee?: string }; id: string; status: string; payment_status: string; created_at: string; paid_at?: string; subtotal: string; delivery_fee: string; delivery_discount: string; total: string; active_total: string; sellers: Seller[]; address: { name: string; phone: string; address: string; area: string } };
const money = (value: string) => `SLE ${decimalMoney(value)}`;
const labels: Record<string, string> = { pending_payment: 'Awaiting payment', pending_confirmation: 'Pending confirmation', confirmed: 'Confirmed', processing: 'Paid', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', paid: 'Paid', unpaid: 'Unpaid' };
function date(value?: string) {
  if (!value || Number.isNaN(Date.parse(value))) return 'Not recorded';
  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
function Badge({ value }: { value: string }) {
  const positive = ['paid', 'delivered'].includes(value), warning = ['unpaid', 'pending_payment', 'pending_confirmation'].includes(value), cancelled = value === 'cancelled';
  return <View style={[s.badge, positive && s.positive, warning && s.warning, cancelled && s.cancelled]}><Text style={[s.badgeText, positive && s.positiveText, warning && s.warningText, cancelled && s.cancelledText]}>{labels[value] || value.replace(/_/g, ' ')}</Text></View>;
}
function Amount({ label, value }: { label: string; value: string }) {
  return <View style={s.between}><Text style={s.muted}>{label}</Text><Text style={s.amount}>{money(value)}</Text></View>;
}
function SellerItems({ seller, orderId }: { seller: Seller; orderId: string }) {
  const [support, setSupport] = useState<'message' | 'issue' | null>(null);
  return <View style={s.card}>
    <View style={s.between}><View style={s.sellerName}><Ionicons name="storefront-outline" size={18} color="#23724C" /><Text style={s.sectionTitle}>{seller.seller_name}</Text></View><Badge value={seller.status} /></View>
    {seller.items.map(item => <View key={item.product_id} style={s.item}><View style={s.itemIcon}><Ionicons name="cube-outline" size={23} color="#54836B" /></View><View style={s.flex}><Text style={s.product}>{item.product.name}</Text><Text style={s.caption}>Qty {item.quantity} · {money(item.unit_price)} each</Text></View><Text style={s.itemAmount}>{money(item.subtotal)}</Text></View>)}
    <Amount label="Delivery" value={seller.delivery_fee} /><Amount label="Delivery discount" value={seller.delivery_discount} />
    {seller.status === 'cancelled' && <Text style={s.caption}>Cancelled items are excluded from your current order amount.</Text>}
    <View style={s.supportActions}>{(['message', 'issue'] as const).map(action => <Pressable key={action} accessibilityRole="button" accessibilityState={{ expanded: support === action }} onPress={() => setSupport(support === action ? null : action)} style={[s.supportButton, support === action && s.supportSelected]}><Ionicons name={action === 'message' ? 'chatbubble-ellipses-outline' : 'help-circle-outline'} size={17} color="#23724C" /><Text style={s.link}>{action === 'message' ? 'Contact seller' : 'Order support'}</Text></Pressable>)}</View>
    {support && <View style={s.supportPanel}>{support === 'message' ? <Inbox orderId={orderId} sellerId={seller.seller_id} recipientName={seller.seller_name} /> : <DisputePanel orderId={orderId} sellerId={seller.seller_id} />}</View>}
  </View>;
}

export function BuyerOrders() {
  const orders = useOrders('customer'), cache = useQueryClient(), email = useAppStore(state => state.email);
  const navigate = useAppStore(state => state.navigate), setPaymentOrderId = useAppStore(state => state.setPaymentOrderId);
  const [selected, setSelected] = useState(''), [receipt, setReceipt] = useState(false), [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState('');
  const detail = useQuery<Order>({ queryKey: ['order-detail', 'customer', email, selected], enabled: !!selected, queryFn: () => cloudRequest(`/orders/${selected}`), staleTime: 15000, refetchInterval: selected ? 15000 : false });
  // Customer order history shows only confirmed purchases. Unpaid checkout
  // records remain in storage for reconciliation but are not presented here.
  const rows: Order[] = (orders.data?.pages.flatMap(page => page.items) ?? [])
    .filter(item => item.payment_status === 'paid');
  const order = detail.data;
  function close() { if (!busy) { setSelected(''); setConfirmCancel(false); setError(''); setSuccess(''); } }
  async function cancel() {
    setBusy(true); setError(''); setSuccess('');
    try {
      await cloudRequest(`/orders/${selected}/cancel`, {});
      setConfirmCancel(false); setSuccess('Your order has been cancelled.');
      await Promise.all(['orders', 'order-detail', 'products', 'seller-products'].map(key => cache.invalidateQueries({ queryKey: [key] })));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not cancel your order. Please try again.'); }
    finally { setBusy(false); }
  }
  return <View style={s.root}>
    <View style={s.between}><View style={s.flex}><Text accessibilityRole="header" style={s.title}>Your orders</Text><Text style={s.subtitle}>Track purchases and keep every detail in one place.</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Refresh orders" disabled={orders.isFetching} onPress={() => void orders.refetch()} style={s.iconButton}>{orders.isFetching ? <ActivityIndicator color="#23724C" /> : <Ionicons name="refresh-outline" size={21} color="#23724C" />}</Pressable></View>
    {orders.isPending && <View style={s.empty}><ActivityIndicator color="#23724C" /><Text style={s.muted}>Loading your orders…</Text></View>}
    {orders.isError && <View style={s.empty}><Text accessibilityRole="alert" style={s.muted}>We couldn’t refresh your orders.</Text><Pressable accessibilityRole="button" onPress={() => void orders.refetch()} style={s.supportButton}><Text style={s.link}>Try again</Text></Pressable></View>}
    {!orders.isPending && !orders.isError && rows.length === 0 && <View style={s.empty}><View style={s.emptyIcon}><Ionicons name="bag-handle-outline" size={32} color="#23724C" /></View><Text style={s.sectionTitle}>Your orders will appear here</Text><Text style={s.centered}>After placing an order, you can track its progress, view your receipt, and contact the seller here.</Text></View>}
    {rows.map(item => {
      const items = item.sellers.flatMap(seller => seller.items), count = items.reduce((sum, product) => sum + product.quantity, 0);
      return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`View order ${item.id.slice(0, 8)}, ${labels[item.status] || item.status}`} onPress={() => { setSelected(item.id); setError(''); setSuccess(''); setConfirmCancel(false); }} style={({ pressed }) => [s.card, pressed && s.pressed]}>
        <View style={s.between}><View style={s.flex}><Text style={s.orderNumber}>Order #{item.id.slice(0, 8).toUpperCase()}</Text><Text style={s.caption}>{date(item.created_at)}</Text></View><Badge value={item.status} /></View>
        <View style={s.listItems}><View style={s.itemIcon}><Ionicons name="bag-handle-outline" size={25} color="#23724C" /></View><View style={s.flex}><Text numberOfLines={2} style={s.product}>{items.slice(0, 2).map(product => product.product.name).join(', ') || 'Order items'}</Text><Text style={s.caption}>{count} {count === 1 ? 'item' : 'items'}{items.length > 2 ? ` · +${items.length - 2} more products` : ''}</Text></View></View>
        <View style={s.cardFooter}><View style={s.flex}><Text style={s.caption}>Current order total</Text><Text style={s.total}>{money(item.charge_total ?? item.active_total ?? item.total)}</Text></View><Badge value={item.payment_status} /><Ionicons name="chevron-forward" size={19} color="#23724C" /></View>
      </Pressable>;
    })}
    {orders.hasNextPage && <GradientButton title="Load more orders" loading={orders.isFetchingNextPage} onPress={() => void orders.fetchNextPage()} />}
    <Modal visible={!!selected && !receipt} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={s.modal}><View style={s.modalHeader}><View style={s.flex}><Text style={s.title}>Order details</Text><Text style={s.caption}>Your purchase, from checkout to delivery</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close order details" disabled={busy} onPress={close} style={s.iconButton}><Ionicons name="close" size={23} color="#243B2F" /></Pressable></View>
        <ScrollView contentContainerStyle={s.detailContent} keyboardShouldPersistTaps="handled">
          {detail.isPending && <ActivityIndicator color="#23724C" />}
          {detail.isError && <View style={s.card}><Text accessibilityRole="alert" style={s.muted}>Could not refresh order details.</Text><GradientButton title="Retry" onPress={() => void detail.refetch()} /></View>}
          {order && <>
            <View style={s.overview}><View style={s.between}><Text style={s.orderNumber}>Order #{order.id.slice(0, 8).toUpperCase()}</Text><Badge value={order.status} /></View><Text selectable style={s.reference}>{order.id}</Text><Text style={s.caption}>Placed on {date(order.created_at)}</Text><View style={s.divider} /><View style={s.between}><Text style={s.muted}>Payment status</Text><Badge value={order.payment_status} /></View>{order.paid_at && <Text style={s.caption}>Payment recorded on {date(order.paid_at)}</Text>}</View>
            <View style={s.card}><View style={s.sectionHeading}><Ionicons name="location-outline" size={20} color="#23724C" /><Text accessibilityRole="header" style={s.sectionTitle}>Delivery information</Text></View><Text style={s.product}>{order.address.name || 'Name not recorded'}</Text><Text style={s.muted}>{order.address.phone || 'Phone not recorded'}</Text><Text style={s.muted}>{[order.address.address, order.address.area].filter(Boolean).join(', ') || 'Address not recorded'}</Text></View>
            <Text accessibilityRole="header" style={s.sectionTitle}>Items & sellers</Text>
            {order.sellers.map(seller => <SellerItems key={`${order.id}-${seller.seller_id}`} seller={seller} orderId={order.id} />)}
            <View style={s.card}><View style={s.sectionHeading}><Ionicons name="wallet-outline" size={20} color="#23724C" /><Text accessibilityRole="header" style={s.sectionTitle}>Payment summary</Text></View><Amount label="Products" value={order.subtotal} /><Amount label="Delivery" value={order.delivery_fee} /><Amount label="Delivery discount" value={order.delivery_discount} /><Amount label="Original order total" value={order.total} /><View style={s.totalBox}><Text style={s.totalLabel}>{order.payment_status === 'paid' ? 'Recorded payment total' : 'Current order total'}</Text><Text style={s.total}>{money(order.charge_total ?? order.active_total ?? order.total)}</Text></View>{order.payment_status === 'paid' ? <GradientButton title="View payment receipt" onPress={() => setReceipt(true)} /> : order.status === 'pending_payment' ? <><Text style={s.caption}>Complete payment to continue with fulfilment.</Text><GradientButton title="Pay now" onPress={() => { setPaymentOrderId(order.id); navigate('payment'); }} /></> : <Text style={s.caption}>Fulfilment starts after payment is recorded.</Text>}</View>
            {!!success && <Text accessibilityRole="alert" style={s.success}>{success}</Text>}
            {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
            {order.status === 'pending_payment' && <View style={s.card}>{confirmCancel ? <><Text style={s.sectionTitle}>Cancel this unpaid order?</Text><Text style={s.muted}>All items in this order will be cancelled.</Text><GradientButton title="Keep my order" disabled={busy} onPress={() => setConfirmCancel(false)} /><Pressable accessibilityRole="button" disabled={busy} onPress={() => void cancel()} style={s.cancelButton}><Text style={s.error}>{busy ? 'Cancelling…' : 'Confirm cancellation'}</Text></Pressable></> : <Pressable accessibilityRole="button" onPress={() => setConfirmCancel(true)} style={s.cancelButton}><Text style={s.error}>Cancel unpaid order</Text></Pressable>}</View>}
          </>}
        </ScrollView>
      </SafeAreaView>
    </Modal>
    {receipt && selected && <ReceiptViewer orderId={selected} onClose={() => setReceipt(false)} />}
  </View>;
}

const s = StyleSheet.create({
  root: { gap: 16 }, flex: { flex: 1, minWidth: 0 }, between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  title: { color: '#183D2A', fontSize: 23, fontWeight: '800' }, subtitle: { color: '#728078', fontSize: 12, lineHeight: 19, marginTop: 5 },
  iconButton: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#EAF4EE', alignItems: 'center', justifyContent: 'center' },
  card: { padding: 16, borderWidth: 1, borderColor: '#DFE9E2', borderRadius: 16, backgroundColor: '#FFF', gap: 12 }, pressed: { backgroundColor: '#F2F8F4' },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, backgroundColor: '#EAF1FB', alignSelf: 'flex-start' }, badgeText: { fontSize: 11, fontWeight: '600', color: '#35649C' },
  positive: { backgroundColor: '#E6F5EB' }, positiveText: { color: '#227448' }, warning: { backgroundColor: '#FFF3D9' }, warningText: { color: '#89621B' }, cancelled: { backgroundColor: '#FCEDEC' }, cancelledText: { color: '#A84444' },
  orderNumber: { fontSize: 14, fontWeight: '700', color: '#223F2F', flexShrink: 1 }, caption: { fontSize: 11, color: '#748279', lineHeight: 18, marginTop: 3 },
  product: { fontSize: 14, color: '#294434', fontWeight: '600', lineHeight: 21 }, listItems: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  itemIcon: { width: 46, height: 46, borderRadius: 12, backgroundColor: '#F0F6F2', alignItems: 'center', justifyContent: 'center' },
  cardFooter: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#EDF2EE' }, total: { fontSize: 20, fontWeight: '800', color: '#1C643D' },
  empty: { padding: 24, borderRadius: 16, backgroundColor: '#F5F9F6', alignItems: 'center', gap: 14 }, emptyIcon: { padding: 18, borderRadius: 40, backgroundColor: '#E6F2E9' }, centered: { color: '#748279', fontSize: 13, lineHeight: 21, textAlign: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#274735', flexShrink: 1 }, muted: { fontSize: 13, color: '#6B7D71', lineHeight: 21, flexShrink: 1 }, amount: { fontSize: 13, color: '#304B3B', fontWeight: '600' },
  modal: { flex: 1, backgroundColor: '#F4F8F5' }, modalHeader: { paddingHorizontal: 20, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: '#E0EAE3', backgroundColor: '#FFF' },
  detailContent: { padding: 16, paddingBottom: 36, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center' }, overview: { padding: 18, borderRadius: 16, backgroundColor: '#EAF4ED', gap: 10, borderWidth: 1, borderColor: '#D6E8DC' }, reference: { fontSize: 11, color: '#688271' }, divider: { height: 1, backgroundColor: '#D9E6DD', marginVertical: 3 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }, sellerName: { flexDirection: 'row', gap: 8, alignItems: 'center', flex: 1 },
  item: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#EFF3F0' }, itemAmount: { fontSize: 12, fontWeight: '700', color: '#34513F' },
  supportActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }, supportButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 9, padding: 12, backgroundColor: '#F0F6F2', minHeight: 44 }, supportSelected: { backgroundColor: '#DAEDDF' }, link: { fontSize: 12, fontWeight: '600', color: '#23724C' }, supportPanel: { borderTopWidth: 1, borderTopColor: '#DFE9E2', paddingTop: 16 },
  totalBox: { padding: 14, borderRadius: 10, backgroundColor: '#EDF6EF', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginVertical: 4 }, totalLabel: { fontSize: 13, fontWeight: '600', color: '#365D44', flexShrink: 1 },
  cancelButton: { padding: 12, alignItems: 'center', minHeight: 44 }, error: { color: '#A44343', fontSize: 13, lineHeight: 20 }, success: { color: '#227448', fontSize: 13, lineHeight: 20 },
});
