import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, ActivityIndicator, Linking, AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import { cloudRequest } from '../api/cloud';
import { decimalMoney } from '../api/money';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
import { ReceiptViewer } from '../components/ReceiptViewer';
import { GradientButton } from '../components/GradientButton';

export function PaymentScreen() {
  const { navigate, email, checkoutProductId, paymentOrderId, setPaymentOrderId } = useAppStore();
  const cache = useQueryClient();
  const session = cache.getQueryData<{ quote: any; selection: string | null; idempotencyKey: string }>(['checkout-payment', email]);
  const quote = session?.selection === checkoutProductId ? session.quote : null;
  const [orderId, setOrderId] = useState(paymentOrderId || '');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [paymentCode, setPaymentCode] = useState('');
  const [receiptOpen, setReceiptOpen] = useState(false);
  const submitting = useRef(false);
  const payment = useQuery({ queryKey: ['monime-payment', email, orderId], enabled: !!orderId,
    queryFn: () => cloudRequest(`/orders/${orderId}/payment`), refetchInterval: 5000 });
  const order = payment.data?.order;
  const paid = order?.payment_status === 'paid';
  const pricing = useQuery({ queryKey: ['monime-pricing', email, orderId, payment.data?.checkout_status], enabled: !!orderId && !paid,
    queryFn: () => cloudRequest(`/orders/${orderId}/payment-quote`), retry: false });
  const breakdown = payment.data?.breakdown && !['expired', 'cancelled'].includes(payment.data.checkout_status)
    ? payment.data.breakdown : pricing.data;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && orderId) void payment.refetch();
    });
    return () => subscription.remove();
  }, [orderId]);
  useEffect(() => {
    if (paid) void Promise.allSettled(['cart', 'products', 'orders'].map(key => cache.invalidateQueries({ queryKey: [key] })));
  }, [paid]);
  useEffect(() => {
    const message = payment.error instanceof Error ? payment.error.message : '';
    if (/order not found/i.test(message)) {
      // The saved order may have been cancelled/expired by reconciliation or
      // administration. Never retry a stale order ID; create a fresh order.
      setOrderId('');
      setPaymentOrderId(null);
      cache.removeQueries({ queryKey: ['monime-payment', email], exact: false });
      cache.removeQueries({ queryKey: ['monime-pricing', email], exact: false });
      cache.removeQueries({ queryKey: ['checkout-payment', email], exact: true });
      setError('Your previous payment order is no longer active. Please review checkout again.');
      navigate('checkout');
    }
  }, [payment.error, email, navigate, setPaymentOrderId]);

  async function prepareOrder() {
    if (submitting.current || !quote || !session) return;
    submitting.current = true; setBusy(true); setError('');
    try {
      const created = await cloudRequest('/orders', { quote_id: quote.quote_id, idempotency_key: session.idempotencyKey });
      setOrderId(created.id); setPaymentOrderId(created.id);
      cache.removeQueries({ queryKey: ['checkout-payment', email], exact: true });
      await cache.invalidateQueries({ queryKey: ['cart'] });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not prepare your order.'); }
    finally { submitting.current = false; setBusy(false); }
  }
  async function pay() {
    if (submitting.current || !breakdown || !orderId) return;
    submitting.current = true; setBusy(true); setError('');
    try {
      const checkout = await cloudRequest(`/orders/${orderId}/checkout`, { expected_total: breakdown.total });
      try {
        const code = await cloudRequest(`/orders/${orderId}/payment-code`, { expected_total: breakdown.total });
        if (code.payment_code) setPaymentCode(code.payment_code);
      } catch { /* Hosted checkout remains available if code generation is unavailable. */ }
      await payment.refetch();
      if (checkout.status !== 'completed') await Linking.openURL(checkout.redirect_url);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open Monime checkout. Please retry.'); }
    finally { submitting.current = false; setBusy(false); }
  }
  const viewOrders = () => { useAppStore.getState().setProfileSection('My Orders'); navigate('profile'); };
  return <SafeAreaView style={s.root}>
    <View style={s.header}><Pressable accessibilityRole="button" accessibilityLabel="Back to orders" onPress={viewOrders} style={s.backButton}><Ionicons name="arrow-back" size={23} color={colors.navy}/></Pressable><Text style={s.title}>{paid ? 'Payment confirmed' : 'Secure payment'}</Text></View>
    <ScrollView contentContainerStyle={s.content}>
      <View style={s.mobilePanel}>
        <Ionicons name={paid ? 'checkmark-circle' : 'shield-checkmark-outline'} size={48} color={colors.pink}/>
        <Text accessibilityRole="header" style={s.heading}>{paid ? 'Thank you for your order' : 'Pay with Monime'}</Text>
        <Text style={s.successCopy}>{paid ? 'Your payment is verified. Follow delivery progress in My Orders.' : 'One payment covers your entire order. Pay using Orange Money or Afrimoney on Monime?s secure page.'}</Text>
        {!orderId && quote && <><Text style={s.summaryValue}>Products and delivery: SLE {decimalMoney(quote.total)}</Text><Text style={s.inputHint}>Review the final total, including the 5% platform fee and payment charges, before paying.</Text><GradientButton title="Review payment total" loading={busy} onPress={() => void prepareOrder()}/></>}
        {!orderId && !quote && <Pressable onPress={() => navigate('checkout')}><Text style={s.linkText}>Return to checkout</Text></Pressable>}
        {!!orderId && (payment.isPending || pricing.isPending && !paid) && <ActivityIndicator color={colors.pink}/>}
        {breakdown && <View style={s.confirmationCard}>{([
          ['Products and delivery', 'order_amount'], ['Platform service fee (5%)', 'platform_fee'],
          ['Seller transfer fees', 'payout_fee'], ['Payment processing', 'collection_fee'], ['Total to pay', 'total']
        ] as const).map(([label, key]) => <View key={key} style={s.summaryRow}><Text style={s.summaryLabel}>{label}</Text><Text style={s.summaryValue}>SLE {decimalMoney(breakdown[key])}</Text></View>)}</View>}
        {!!payment.data?.records?.length && <View style={s.recordsCard}>
          <Text style={s.recordsTitle}>Payment records</Text>
          <View style={s.recordsHeader}><Text style={s.recordCell}>Payment</Text><Text style={s.recordCell}>Status</Text><Text style={s.recordCell}>Amount</Text></View>
          {payment.data.records.map((record: any, index: number) => <View key={`${record.type}-${record.seller_id || index}`} style={s.recordRow}>
            <Text style={s.recordCell}>{record.type === 'buyer_collection' ? 'Buyer payment' : record.type === 'platform_fee' ? 'Platform fee' : record.type === 'delivery_admin' ? 'Delivery (admin)' : 'Seller payout'}</Text>
            <Text style={[s.recordCell, record.status === 'held' && s.heldText]}>{record.status}</Text>
            <Text style={s.recordCell}>{record.amount ? `SLE ${decimalMoney(record.amount)}` : '—'}</Text>
          </View>)}
        </View>}
        {!!paymentCode && !paid && <View style={s.codeCard}><Text style={s.recordsTitle}>Monime payment code</Text><Text selectable style={s.paymentCode}>{paymentCode}</Text><Text style={s.inputHint}>Enter or scan this code in Monime. Pay only once; the seller payout is released automatically after confirmation.</Text></View>}
        {paid && <><Text selectable style={s.referenceValue}>{orderId}</Text><GradientButton title="See receipts" onPress={() => setReceiptOpen(true)}/><GradientButton title="View My Orders" onPress={viewOrders}/></>}
        {!paid && orderId && breakdown && <><Text style={s.inputHint}>Approve payment only through Monime and your wallet provider. Payment records update automatically.</Text><GradientButton title={payment.data?.checkout_status === 'pending' ? 'Continue on Monime' : 'Pay with Monime'} loading={busy} onPress={() => void pay()}/></>}
        {payment.data?.checkout_status === 'review' && <Text accessibilityRole="alert" style={s.error}>This payment needs administrator review. Do not pay again.</Text>}
        {(pricing.error || payment.error || error) && <Text accessibilityRole="alert" style={s.error}>{error || pricing.error?.message || payment.error?.message}</Text>}
        {!!orderId && !paid && <Pressable onPress={() => { void pricing.refetch(); void payment.refetch(); }} style={s.returnLink}><Text style={s.linkText}>Refresh payment details</Text></Pressable>}
      </View>
    </ScrollView>
    {receiptOpen && paid && <ReceiptViewer orderId={orderId} role="customer" onClose={() => setReceiptOpen(false)}/>}
  </SafeAreaView>;
}
const s = StyleSheet.create({
  success: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 12 },
  successHalo: { padding: 12, borderRadius: 60, backgroundColor: '#EBF8F0', marginBottom: 22 },
  successEyebrow: { fontSize: 11, letterSpacing: 1.8, fontWeight: '700', color: colors.pink, marginBottom: 8 },
  confirmationCard: { width: '100%', marginTop: 26, borderRadius: 20, borderWidth: 1, borderColor: '#E2EBE6', backgroundColor: '#FFFFFF', overflow: 'hidden' },
  recordsCard: { width: '100%', marginTop: 18, borderRadius: 16, borderWidth: 1, borderColor: '#E2EBE6', backgroundColor: '#FFFFFF', overflow: 'hidden' },
  recordsTitle: { padding: 16, fontSize: 15, fontWeight: '700', color: '#203B30' },
  recordsHeader: { flexDirection: 'row', backgroundColor: '#F5FAF7', padding: 12 },
  recordRow: { flexDirection: 'row', padding: 12, borderTopWidth: 1, borderTopColor: '#EEF2EF' },
  recordCell: { flex: 1, fontSize: 11, lineHeight: 17, color: '#64736E' },
  heldText: { color: '#A15C00', fontWeight: '700' },
  codeCard: { width: '100%', marginTop: 18, padding: 16, borderRadius: 16, backgroundColor: '#F5FAF7', borderWidth: 1, borderColor: '#CBE7D5' },
  paymentCode: { fontSize: 24, fontWeight: '800', letterSpacing: 1.5, color: '#075E3D', marginTop: 4 },
  confirmationAmount: { alignItems: 'center', padding: 24, gap: 9, backgroundColor: '#F5FAF7', borderBottomWidth: 1, borderBottomColor: '#E2EBE6' },
  paidAmount: { fontSize: 30, lineHeight: 40, fontWeight: '800', color: '#142D25', textAlign: 'center' },
  paidBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: '#E3F3E9' },
  paidBadgeText: { fontSize: 12, fontWeight: '600', color: colors.pink },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, padding: 18 },
  summaryLabel: { fontSize: 13, lineHeight: 20, color: '#64736E' },
  summaryValue: { fontSize: 13, lineHeight: 20, fontWeight: '600', color: '#203B30' },
  referenceRow: { paddingHorizontal: 18, paddingBottom: 18, gap: 6 },
  referenceValue: { fontSize: 12, lineHeight: 19, color: '#203B30', flexShrink: 1 },
  demoNotice: { width: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: 9, padding: 13, backgroundColor: '#F3F6F9', borderRadius: 12, marginTop: 14 },
  demoNoticeText: { flex: 1, fontSize: 12, lineHeight: 19, color: '#526579' },
  primarySuccessButton: { minHeight: 54, padding: 16, borderRadius: 14, backgroundColor: colors.pink, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10 },
  secondarySuccessButton: { minHeight: 52, padding: 15, borderRadius: 14, borderWidth: 1, borderColor: '#DCE6E0', alignItems: 'center', justifyContent: 'center' },
  secondarySuccessText: { fontSize: 15, fontWeight: '600', color: '#24543D' },
  successPressed: { opacity: 0.75 },
  successContent: { paddingTop: 28, paddingBottom: 28 },
  successActions: { width: '100%', gap: 12, marginTop: 24 },
  successAction: { minHeight: 48, borderRadius: 28, paddingHorizontal: 20, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
  successActionText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  brand: { fontSize: 19, fontWeight: '800', color: colors.navy, textAlign: 'center' },
  receiptTitle: { fontSize: 15, color: colors.muted, marginTop: 5, marginBottom: 22 },
  successIcon: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  successTitle: { fontSize: 28, lineHeight: 36, fontWeight: '800', color: '#142D25', textAlign: 'center', marginBottom: 10 },
  successCopy: { fontSize: 15, lineHeight: 23, color: '#64736E', textAlign: 'center', maxWidth: 330 },
  orderReference: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 28 },
  successButtons: { alignSelf: 'stretch', marginTop: 28 },
  processing: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18, paddingVertical: 40 },
  processingTitle: { fontSize: 22, fontWeight: '700', color: colors.navy, textAlign: 'center' },
  receiptRow: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.border },
  receiptLabel: { color: colors.muted, fontSize: 14 },
  receiptValue: { color: colors.navy, fontSize: 14, fontWeight: '700', maxWidth: '62%', textAlign: 'right' },
  root: { flex: 1, backgroundColor: 'white' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F0F2F4' },
  backButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F5F7F8', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'left', fontSize: 18, fontWeight: '700', color: '#10162F' },
  keyboard: { flex: 1 },
  content: { flexGrow: 1, padding: 24, paddingTop: 30, paddingBottom: 24, width: '100%', maxWidth: 520, alignSelf: 'center' },
  mobilePanel: { width: '100%' },
  eyebrow: { fontSize: 11, letterSpacing: 1.6, fontWeight: '700', color: '#000000', marginBottom: 10 },
  heading: { fontSize: 22, lineHeight: 29, fontWeight: '700', color: '#10162F', marginBottom: 8 },
  subtitle: { fontSize: 13, lineHeight: 20, color: '#6B7485', marginBottom: 26 },
  providers: { gap: 12, marginBottom: 28 },
  providerRow: { flexDirection: 'row', alignItems: 'center', minHeight: 78, padding: 14, gap: 12, borderRadius: 16, borderWidth: 1.5, borderColor: '#E5E9ED', backgroundColor: '#FFFFFF' },
  providerSelected: { borderColor: '#13854E', backgroundColor: '#F2FAF5' },
  providerPressed: { backgroundColor: '#F5F8F6' },
  logoSlot: { width: 48, height: 48, borderRadius: 11, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  orangeLogo: { width: 44, height: 32 },
  afriLogo: { width: 32, height: 38 },
  providerName: { flex: 1, fontSize: 15, fontWeight: '600', color: '#10162F' },
  checkSlot: { width: 24, alignItems: 'center' },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: '#10162F', marginBottom: 10 },
  phoneInput: { minHeight: 52, borderWidth: 1.5, borderColor: '#DDE3E8', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: '#10162F', backgroundColor: '#FAFBFC' },
  focusedInput: { borderColor: '#E0E6F4', backgroundColor: '#FFFFFF', boxShadow: '0 0 0 2px #DCE3ED', outlineWidth: 0 },
  inputHint: { fontSize: 12, lineHeight: 18, color: '#6B7485', marginTop: 8 },
  invalidInput: { borderColor: '#B42345' },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginTop: 30, padding: 18, borderRadius: 16, backgroundColor: '#F5F7F8' },
  totalHint: { fontSize: 12, color: '#6B7485', marginTop: 5 },
  paySection: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16, borderTopWidth: 1, borderTopColor: '#F0F2F4', backgroundColor: '#FFFFFF' },
  payButton: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 12 },
  payButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', textAlign: 'center' },
  amountLabel: { fontSize: 13, fontWeight: '600', color: '#465164' },
  amount: { fontSize: 19, fontWeight: '700', color: '#10162F', flexShrink: 1 },
  notice: { fontSize: 15, lineHeight: 23, color: '#626C72', marginTop: 14, textAlign: 'center' },
  returnLink: { paddingVertical: 16, alignItems: 'center' },
  linkText: { fontSize: 14, color: colors.pink, textAlign: 'center', fontWeight: '600' },
  error: { fontSize: 14, lineHeight: 21, color: '#B42345', marginVertical: 12 }
});

