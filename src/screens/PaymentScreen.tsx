import React, { useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Image, TextInput, KeyboardAvoidingView, Platform, Modal } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GradientButton } from '../components/GradientButton';
import { cloudRequest } from '../api/cloud';
import { decimalMoney } from '../api/money';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';

export function PaymentScreen() {
  const { navigate, email, checkoutProductId } = useAppStore();
  const cache = useQueryClient();
  const session = cache.getQueryData<{ quote: any; selection: string | null; idempotencyKey: string }>(['checkout-payment', email]);
  const quote = session?.selection === checkoutProductId ? session.quote : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<any>(null);
  const [paid, setPaid] = useState(false);
  const [provider, setProvider] = useState<'orange' | 'afri'>('orange');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [confirmDemo, setConfirmDemo] = useState(false);
  const providerName = provider === 'orange' ? 'OrangeMoney' : 'Afrimoney';
  const submitting = useRef(false);

  function requestPayment() {
    const digits = phone.replace(/[\s()-]/g, '');
    if (!/^(?:\+?232|0)?\d{8}$/.test(digits)) {
      setPhoneError('Enter an 8-digit mobile number, optionally starting with +232.');
      return;
    }
    setPhoneError('');
    setConfirmDemo(true);
  }

  async function recordDemoPayment(existingOrder = order) {
    if (submitting.current || busy) return;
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
      const result = await cloudRequest(`/orders/${currentOrder.id}/simulate-payment`, {});
      if (result?.payment_status !== 'paid' || result?.id !== currentOrder.id) {
        throw new Error('Payment has not been confirmed. Please retry.');
      }
      setOrder(result);
      setPaid(true);
      await Promise.allSettled(['cart', 'products', 'orders'].map(key => cache.invalidateQueries({ queryKey: [key] })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record the demo payment. Please retry.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }


  return <SafeAreaView style={s.root}>
    <View style={s.header}><Pressable style={s.backButton} accessibilityRole="button" accessibilityLabel={paid ? "Back to home" : "Back to checkout"} disabled={busy} onPress={() => navigate(paid ? 'home' : 'checkout')}><Ionicons name="arrow-back" size={23} color={paid ? "#11934D" : "#10162F"} /></Pressable><Text style={s.title}>{paid ? 'Order Created' : order ? 'Complete Order' : 'Payment'}</Text></View>
    <KeyboardAvoidingView style={s.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, paid && s.successContent]}>
      {paid ? <View style={s.success}>
        <LinearGradient colors={['#0AA34D', '#004C32']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.successIcon}>
          <Ionicons name="checkmark" size={82} color="white" />
        </LinearGradient>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.successTitle}>Payment Successful!</Text>
        <Text style={s.successCopy}>Your order has been{'\n'}paid successfully.</Text>
        <Text selectable style={s.orderReference}>Order #{order.id}</Text>
        <Text style={s.simulationNote}>Demo payment recorded. No money was transferred.</Text>
        <View style={s.successActions}>
          {[
            { title: 'Continue', action: () => navigate('home') },
            { title: 'View My Orders', action: () => { useAppStore.getState().setProfileSection('My Orders'); navigate('profile'); } }
          ].map(button => <Pressable key={button.title} accessibilityRole="button" accessibilityLabel={button.title} onPress={button.action} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
            <LinearGradient colors={['#0AA34D', '#004C32']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.successAction}><Text style={s.successActionText}>{button.title}</Text></LinearGradient>
          </Pressable>)}
        </View>
      </View> : order ? <View style={s.pending}>
        <Ionicons name="time-outline" size={52} color={colors.pink} />
        <Text accessibilityRole="header" style={s.successTitle}>Order not paid yet</Text>
        <Text style={s.notice}>Your order is saved, but no payment was recorded yet. You can retry the demo payment.</Text>
        <Text selectable style={s.orderReference}>Order #{order.id}</Text>
        <View style={s.successButtons}><GradientButton title="Retry demo payment" loading={busy} onPress={() => void recordDemoPayment(order)} /></View>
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
        <View style={s.amountRow}><View><Text style={s.amountLabel}>Total to pay</Text><Text style={s.totalHint}>Including delivery</Text></View><Text style={s.amount}>{quote ? `NLE ${decimalMoney(quote.total)}` : 'Not confirmed'}</Text></View>
        {!quote && <Pressable accessibilityRole="button" onPress={() => navigate('checkout')} style={s.returnLink}><Text style={s.linkText}>Return to checkout to confirm your delivery cost.</Text></Pressable>}
      </>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    </ScrollView>
        {!paid && !order && <View style={s.paySection}>
          <Pressable accessibilityRole="button" accessibilityLabel="Pay Now" accessibilityState={{ disabled: !quote || busy }} disabled={!quote || busy} onPress={requestPayment} style={({ pressed }) => ({ opacity: !quote || busy ? 0.5 : pressed ? 0.85 : 1 })}>
            <LinearGradient colors={['#00A443', '#00723C', '#004B30']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.payButton}><Text style={s.payButtonText}>Pay Now</Text></LinearGradient>
          </Pressable>
        </View>}
    </KeyboardAvoidingView>
    <Modal visible={confirmDemo} transparent animationType="fade" onRequestClose={() => setConfirmDemo(false)}>
      <View style={s.modalBackdrop}><View style={s.modalCard} accessibilityViewIsModal>
        <Text accessibilityRole="header" style={s.modalTitle}>Try a demo payment</Text>
        <Text style={s.modalCopy}>Mobile money payments are not connected yet. Continuing will mark this order as paid for demonstration only. No money will be collected from your {providerName} account.</Text>
        <GradientButton title="Continue with demo" onPress={() => { setConfirmDemo(false); void recordDemoPayment(null); }} />
        <Pressable accessibilityRole="button" onPress={() => setConfirmDemo(false)} style={s.returnLink}><Text style={s.cancelText}>Cancel</Text></Pressable>
      </View></View>
    </Modal>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  success: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 32 },
  successContent: { paddingTop: 16, paddingBottom: 28 },
  simulationNote: { fontSize: 11, lineHeight: 16, color: '#7D8493', textAlign: 'center', marginTop: 10 },
  successActions: { width: '100%', maxWidth: 320, gap: 18, marginTop: 36 },
  successAction: { minHeight: 48, borderRadius: 28, paddingHorizontal: 20, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
  successActionText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  brand: { fontSize: 19, fontWeight: '800', color: colors.navy, textAlign: 'center' },
  receiptTitle: { fontSize: 15, color: colors.muted, marginTop: 5, marginBottom: 22 },
  successIcon: { width: 124, height: 124, borderRadius: 62, alignItems: 'center', justifyContent: 'center', marginBottom: 42 },
  successTitle: { fontSize: 28, lineHeight: 36, fontWeight: '800', color: '#000000', textAlign: 'center', marginBottom: 22 },
  successCopy: { fontSize: 22, lineHeight: 34, color: '#000000', textAlign: 'center' },
  orderReference: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 28 },
  successButtons: { alignSelf: 'stretch', marginTop: 28 },
  pending: { alignItems: 'center', paddingTop: 32 },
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
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(16,22,47,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 420, backgroundColor: '#FFFFFF', borderRadius: 20, padding: 24 },
  modalTitle: { color: '#10162F', fontSize: 22, fontWeight: '800' },
  modalCopy: { color: '#51596A', fontSize: 15, lineHeight: 23, marginVertical: 18 },
  cancelText: { color: '#10162F', fontSize: 16, fontWeight: '600' },
  amountLabel: { fontSize: 13, fontWeight: '600', color: '#465164' },
  amount: { fontSize: 19, fontWeight: '700', color: '#10162F', flexShrink: 1 },
  notice: { fontSize: 15, lineHeight: 23, color: '#626C72', marginTop: 14, textAlign: 'center' },
  returnLink: { paddingVertical: 16, alignItems: 'center' },
  linkText: { fontSize: 14, color: colors.pink, textAlign: 'center', fontWeight: '600' },
  error: { fontSize: 14, lineHeight: 21, color: '#B42345', marginVertical: 12 }
});

