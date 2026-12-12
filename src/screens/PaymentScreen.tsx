import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Image, TextInput, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import { cloudRequest } from '../api/cloud';
import { decimalMoney } from '../api/money';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
import { ReceiptViewer } from '../components/ReceiptViewer';

export function PaymentScreen() {
  const { navigate, email, checkoutProductId, paymentOrderId, setPaymentOrderId } = useAppStore();
  const cache = useQueryClient();
  const session = cache.getQueryData<{ quote: any; selection: string | null; idempotencyKey: string }>(['checkout-payment', email]);
  const quote = session?.selection === checkoutProductId ? session.quote : null;
  const winnerOrder = useQuery({ queryKey: ['winner-payment-order', paymentOrderId], enabled: !!paymentOrderId, queryFn: () => cloudRequest(`/orders/${paymentOrderId}`), staleTime: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<any>(null);
  const [paid, setPaid] = useState(false);
  const [provider, setProvider] = useState<'orange' | 'afri'>('orange');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [pinStep, setPinStep] = useState(false), [pin, setPin] = useState('');
  const [receiptOpen, setReceiptOpen] = useState(false);
  const providerName = provider === 'orange' ? 'OrangeMoney' : 'Afrimoney';
  const submitting = useRef(false);
  useEffect(() => { if (winnerOrder.data) setOrder(winnerOrder.data); }, [winnerOrder.data]);

  function requestPayment() {
    const digits = phone.replace(/[\s()-]/g, '');
    if (!/^(?:\+?232|0)?\d{8}$/.test(digits)) {
      setPhoneError('Enter an 8-digit mobile number, optionally starting with +232.');
      return;
    }
    setPhoneError('');
    setError(''); setPin(''); setPinStep(true);
  }

  async function recordDemoPayment(existingOrder = order) {
    if (submitting.current || busy) return;
    if (!/^[0-9]{4}$/.test(pin)) { setError('Enter any four digits for the test PIN.'); return; }
    setPin('');
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      let currentOrder = existingOrder;
      if (!currentOrder) {
        if (!quote || !session) throw new Error('Confirm your delivery details before placing the order.');
        currentOrder = await cloudRequest('/orders', { quote_id: quote.quote_id, idempotency_key: session.idempotencyKey });
        setOrder(currentOrder);
        cache.removeQueries({ queryKey: ['checkout-payment', email], exact: true });
      }
      const result = await cloudRequest(`/orders/${currentOrder.id}/simulate-payment`, { provider, phone: phone.replace(/[\s()-]/g, '') });
      if (result?.payment_status !== 'paid' || result?.id !== currentOrder.id) {
        throw new Error('Payment has not been confirmed. Please retry.');
      }
      setOrder(result);
      setPaid(true); setPinStep(false);
      if (paymentOrderId) setPaymentOrderId(null);
      await Promise.allSettled(['cart', 'products', 'orders'].map(key => cache.invalidateQueries({ queryKey: [key] })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record the payment. Please retry.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <SafeAreaView style={s.root}>
    <View style={s.header}><Pressable style={s.backButton} accessibilityRole="button" accessibilityLabel={paid ? "Back to home" : paymentOrderId ? 'Back to auction' : "Back to checkout"} disabled={busy} onPress={() => navigate(paid ? 'home' : paymentOrderId ? 'auction' : 'checkout')}><Ionicons name="arrow-back" size={23} color={paid ? colors.pink : colors.navy} /></Pressable><Text style={s.title}>{paid ? 'Order confirmation' : order ? 'Complete Order' : 'Payment'}</Text></View>
    <KeyboardAvoidingView style={s.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, paid && s.successContent]}>
      {paid ? <View style={s.success}>
        <View style={s.successHalo}>
          <LinearGradient colors={[colors.pink, '#08442e']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.successIcon}>
            <Ionicons name="checkmark" size={48} color="white" />
          </LinearGradient>
        </View>
        <Text style={s.successEyebrow}>ORDER CONFIRMED</Text>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.successTitle}>Payment successful</Text>
        <Text style={s.successCopy}>Thank you for your order. You can follow its progress in My Orders.</Text>
        <View style={s.confirmationCard}>
          <View style={s.confirmationAmount}>
            <Text style={s.summaryLabel}>Recorded payment</Text>
            <Text selectable style={s.paidAmount}>NLE {decimalMoney(order.active_total ?? order.total)}</Text>
            <View style={s.paidBadge}><Ionicons name="checkmark-circle" size={15} color={colors.pink} /><Text style={s.paidBadgeText}>Payment recorded</Text></View>
          </View>
          <View style={s.summaryRow}><Text style={s.summaryLabel}>Payment type</Text><Text style={s.summaryValue}>Payment</Text></View>
          <View style={s.referenceRow}><Text style={s.summaryLabel}>Order reference</Text><Text selectable style={s.referenceValue}>{order.id}</Text></View>
        </View>
        <View style={s.demoNotice}><Ionicons name="information-circle-outline" size={20} color={colors.pink} /><Text style={s.demoNoticeText}>No money was transferred. Your order is pending until an administrator confirms it.</Text></View>
        <View style={s.successActions}><Pressable accessibilityRole="button" accessibilityLabel="See receipts" onPress={() => setReceiptOpen(true)} style={s.secondarySuccessButton}><Text style={s.secondarySuccessText}>See receipts</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="View My Orders" onPress={() => { useAppStore.getState().setProfileSection('My Orders'); navigate('profile'); }} style={({ pressed }) => [s.primarySuccessButton, pressed && s.successPressed]}>
            <Text style={s.successActionText}>View My Orders</Text><Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Continue shopping" onPress={() => navigate('home')} style={({ pressed }) => [s.secondarySuccessButton, pressed && s.successPressed]}>
            <Text style={s.secondarySuccessText}>Continue shopping</Text>
          </Pressable>
        </View>
      </View> : winnerOrder.isPending && paymentOrderId && !order ? <View style={s.processing}><ActivityIndicator size="large" color={colors.pink}/><Text style={s.processingTitle}>Loading your auction order</Text></View> : winnerOrder.isError && paymentOrderId && !order ? <View style={s.mobilePanel}><Text accessibilityRole="alert" style={s.error}>Could not load your auction order. Please return to the auction and try again.</Text><Pressable onPress={()=>void winnerOrder.refetch()} style={s.returnLink}><Text style={s.linkText}>Retry</Text></Pressable></View> : busy ? <View style={s.processing} accessibilityLiveRegion="polite">
        <ActivityIndicator size="large" color={colors.pink} />
        <Text accessibilityRole="header" style={s.processingTitle}>Processing payment</Text>
        <Text style={s.successCopy}>Please wait while we confirm your payment.</Text>
      </View> : pinStep ? <View style={s.mobilePanel}>
        <Ionicons name="lock-closed-outline" size={40} color={colors.pink} />
        <Text accessibilityRole="header" style={s.heading}>Confirm simulation payment</Text>
        <Text style={s.subtitle}>{providerName}: {phone}</Text>
        <Text style={s.fieldLabel}>Test PIN</Text>
        <Text style={s.inputHint}>Enter any four digits. Do not use your real mobile-money PIN or password. This PIN is not sent or saved.</Text>
        <TextInput accessibilityLabel="Four-digit test PIN" value={pin} onChangeText={value => { setPin(value.replace(/[^0-9]/g, '').slice(0, 4)); setError(''); }} keyboardType="number-pad" secureTextEntry maxLength={4} autoComplete="off" autoCorrect={false} style={s.phoneInput} />
        <Pressable accessibilityRole="button" onPress={() => { setPin(''); setPinStep(false); setError(''); }} style={s.returnLink}><Text style={s.linkText}>Change payment details</Text></Pressable>
      </View> : <>
        <View style={s.mobilePanel}>
          <Text style={s.eyebrow}>MOBILE MONEY</Text>
          <Text accessibilityRole="header" style={s.heading}>Choose how to pay</Text>
          <Text style={s.subtitle}>Select your provider and enter your mobile number.</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Mobile money provider" style={s.providers}>
            {(['orange', 'afri'] as const).map(option => <Pressable key={option} accessibilityRole="radio" accessibilityLabel={option === 'orange' ? 'OrangeMoney' : 'Afrimoney'} accessibilityState={{ checked: provider === option, disabled: busy }} disabled={busy} onPress={() => { setProvider(option); setPhoneError(''); }} style={({ pressed }) => [s.providerRow, provider === option && s.providerSelected, pressed && s.providerPressed]}>
              <View style={s.logoSlot}><Image source={option === 'orange' ? require('../assets/orange-money-mark.png') : require('../assets/afrimoney-mark.png')} style={option === 'orange' ? s.orangeLogo : s.afriLogo} resizeMode="contain" accessible={false} /></View>
              <Text style={s.providerName}>{option === 'orange' ? 'OrangeMoney' : 'Afrimoney'}</Text>
              <View style={s.checkSlot}><Ionicons name={provider === option ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={provider === option ? '#13854E' : '#CBD2D9'} /></View>
            </Pressable>)}
          </View>
          <Text style={s.fieldLabel}>{providerName} number</Text>
          <TextInput accessibilityLabel={`${providerName} number`} placeholder="+232 76 000 000" placeholderTextColor="#8992A2" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" value={phone} onFocus={() => setPhoneFocused(true)} onBlur={() => setPhoneFocused(false)} onChangeText={value => { setPhone(value); setPhoneError(''); }} editable={!busy} maxLength={24} style={[s.phoneInput, phoneFocused && s.focusedInput, !!phoneError && s.invalidInput]} />
          <Text style={s.inputHint}>Use the number registered with {providerName}.</Text>
          {!!phoneError && <Text accessibilityRole="alert" style={s.error}>{phoneError}</Text>}
        </View>
        <View style={s.amountRow}><View><Text style={s.amountLabel}>Total to pay</Text><Text style={s.totalHint}>Including delivery</Text></View><Text style={s.amount}>{order || quote ? `NLE ${decimalMoney(order?.active_total ?? order?.total ?? quote.total)}` : 'Not confirmed'}</Text></View>
        {!quote && !order && <Pressable accessibilityRole="button" onPress={() => navigate('checkout')} style={s.returnLink}><Text style={s.linkText}>Return to checkout to confirm your delivery cost.</Text></Pressable>}
      </>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    </ScrollView>
        {!paid && !busy && <View style={s.paySection}>
          <Pressable accessibilityRole="button" accessibilityLabel={pinStep ? "Confirm payment" : "Pay Now"} accessibilityState={{ disabled: (!quote && !order) || busy }} disabled={(!quote && !order) || busy} onPress={pinStep ? () => void recordDemoPayment() : requestPayment} style={({ pressed }) => ({ opacity: (!quote && !order) || busy ? 0.5 : pressed ? 0.85 : 1 })}>
            <LinearGradient colors={['#00A443', '#00723C', '#004B30']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.payButton}><Text style={s.payButtonText}>{pinStep ? 'Confirm payment' : order ? 'Retry payment' : 'Pay Now'}</Text></LinearGradient>
          </Pressable>
          <Text style={s.simulationNote}>No money will be transferred.</Text>
        </View>}
    </KeyboardAvoidingView>
    {receiptOpen && paid && <ReceiptViewer orderId={order.id} onClose={() => setReceiptOpen(false)} />}
  </SafeAreaView>;
}

const s = StyleSheet.create({
  success: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 12 },
  successHalo: { padding: 12, borderRadius: 60, backgroundColor: '#EBF8F0', marginBottom: 22 },
  successEyebrow: { fontSize: 11, letterSpacing: 1.8, fontWeight: '700', color: colors.pink, marginBottom: 8 },
  confirmationCard: { width: '100%', marginTop: 26, borderRadius: 20, borderWidth: 1, borderColor: '#E2EBE6', backgroundColor: '#FFFFFF', overflow: 'hidden' },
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
  simulationNote: { fontSize: 11, lineHeight: 16, color: '#7D8493', textAlign: 'center', marginTop: 10 },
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

