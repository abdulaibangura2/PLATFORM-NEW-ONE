import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet, AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import { cloudRequest } from '../../api/cloud';
import { syncSellerInventory } from '../../api/loginAccount';
import { useAppStore } from '../../store/useAppStore';
import { useSellerStore } from '../../store/useSellerStore';
import { ui } from '../../components/Commerce';
import { Header } from '../../components/Commerce';
import { GradientButton } from '../../components/GradientButton';

export function SellerPendingScreen() {
  const { email, setSellerStatus, navigate, logout } = useAppStore();
  const registration = useSellerStore(s => s.registration);
  const [business, setBusiness] = useState(registration.businessName);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const query = useQuery({ queryKey: ['seller-application', email], queryFn: () => cloudRequest('/seller/application'), refetchInterval: 10000, refetchIntervalInBackground: false, staleTime: 0 });
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void query.refetch(); });
    return () => subscription.remove();
  }, [query.refetch]);
  useEffect(() => {
    if (!query.data || useAppStore.getState().email !== email) return;
    setSellerStatus(query.data.status);
    if (query.data.status === 'approved') {
      navigate('sellerDashboard');
      void syncSellerInventory();
    }
  }, [query.data, email, setSellerStatus, navigate]);
  const status = query.data?.status;
  const rejected = status === 'rejected';
  async function submit() {
        setBusy(true); setError('');
    try {
      await cloudRequest('/seller/application', { business_name: business.trim(), phone: phone.trim() });
      await query.refetch();
    } catch (exc) { setError(exc instanceof Error ? exc.message : 'Could not submit application.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView style={ui.root}><Header title="Seller application" onBack={logout} /><ScrollView contentContainerStyle={s.content}>
    <View style={s.icon}><Ionicons name={rejected ? 'document-text-outline' : 'time-outline'} size={42} color="#16824e" /></View>
    <Text style={s.title}>{query.isPending ? 'Checking your application' : rejected ? 'Application needs attention' : status === 'pending' ? 'Your application is under review' : query.isError ? 'Unable to check your application' : 'Apply to become a seller'}</Text>
    <Text style={s.copy}>{status === 'pending' ? 'Your verified account and seller application have been received. This screen checks for updates automatically. Once approved, your seller dashboard will open.' : rejected ? query.data?.application?.review_reason : 'Submit your business details for administrator approval before accessing seller tools.'}</Text>
    {(status === 'not_submitted' || rejected) && <View style={s.form}><Text style={s.label}>Business name</Text><TextInput accessibilityLabel="Business name" value={business} onChangeText={setBusiness} style={s.input} maxLength={160} /><Text style={s.label}>Sierra Leone phone number</Text><TextInput accessibilityLabel="Business phone number" placeholder="+23276000000" value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={s.input} /><GradientButton title={rejected ? 'Resubmit application' : 'Submit application'} loading={busy} onPress={submit} /></View>}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    {query.isError && <Text accessibilityRole="alert" style={s.error}>Could not load your status. Please retry.</Text>}
    <View style={s.actions}><GradientButton title="Refresh status" loading={query.isFetching} onPress={() => void query.refetch()} /></View>
    <View style={s.actions}><GradientButton title="Sign out" onPress={logout} /></View>
  </ScrollView></SafeAreaView>;
}
const s = StyleSheet.create({ header: { minHeight: 54, paddingHorizontal: 24, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e6e9ee' }, headerTitle: { fontSize: 18, fontWeight: '700', color: '#171827' }, content: { padding: 24 }, icon: { alignSelf: 'center', backgroundColor: '#edf7f1', padding: 24, borderRadius: 50, marginVertical: 24 }, title: { fontSize: 24, fontWeight: '800', color: '#171827', textAlign: 'center' }, copy: { color: '#5e6a79', fontSize: 15, lineHeight: 23, textAlign: 'center', marginVertical: 18 }, actions: { marginTop: 14 }, form: { marginVertical: 12 }, label: { fontWeight: '600', color: '#293443', marginBottom: 8 }, input: { borderWidth: 1, borderColor: '#dce2e8', borderRadius: 10, padding: 14, fontSize: 16, marginBottom: 18 }, error: { color: '#b42346', lineHeight: 20, marginVertical: 12 } });
