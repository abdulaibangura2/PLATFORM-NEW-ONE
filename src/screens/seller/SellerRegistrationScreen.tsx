import React, { useState } from 'react';
import {cloudRequest} from '../../api/cloud';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSellerStore, type RegistrationSection, type SellerRegistration } from '../../store/useSellerStore';
import { useAppStore } from '../../store/useAppStore';
import { Header, ui } from '../../components/Commerce';
import { GradientButton } from '../../components/GradientButton';

const steps: { id: RegistrationSection; title: string; fields: { key: Exclude<keyof SellerRegistration, 'identityDemo' | 'acceptedTerms'>; label: string; placeholder?: string }[] }[] = [
  { id: 'personal', title: 'Personal information', fields: [{ key: 'fullName', label: 'Full name' }, { key: 'email', label: 'Email address' }] },
  { id: 'business', title: 'Business information', fields: [{ key: 'businessName', label: 'Business name' }] },
  { id: 'bank', title: 'Bank information', fields: [{ key: 'bankName', label: 'Bank name' }, { key: 'accountHolder', label: 'Account holder' }] },
  { id: 'shop', title: 'Shop information', fields: [{ key: 'shopName', label: 'Shop name' }, { key: 'shopAddress', label: 'Shop address' }] },
  { id: 'identity', title: 'Identity verification', fields: [] },
  { id: 'terms', title: 'Terms and conditions', fields: [] }
];

export function SellerRegistrationScreen() {
  const { registration, completed, saveSection, finishRegistration } = useSellerStore();
  const navigate = useAppStore(s => s.navigate);
  const [index, setIndex] = useState(0);
  const [values, setValues] = useState<Partial<Record<Exclude<keyof SellerRegistration, 'identityDemo' | 'acceptedTerms'>, string>>>(Object.fromEntries(Object.entries(registration).filter(([,value])=>typeof value==='string')));
  const [error, setError] = useState('');
  const [busy,setBusy]=useState(false);
  const step = steps[index];
  async function next() {
    if (step.fields.some(field => !values[field.key]?.trim())) { setError('Complete all required fields before continuing.'); return; }
    setError('');
    const sectionValues: Partial<SellerRegistration> = {};
    step.fields.forEach(field => { sectionValues[field.key] = values[field.key]?.trim(); });
    if (step.id === 'identity') sectionValues.identityDemo = true;
    if (step.id === 'terms') sectionValues.acceptedTerms = true;
    saveSection(step.id, sectionValues);
    if (index < steps.length - 1) { setIndex(index + 1); return; }
    setBusy(true);
    try {
      const current=useSellerStore.getState().registration;
      await cloudRequest('/me',{name:current.fullName},undefined,'PATCH');
      await cloudRequest('/seller/profile',{business_name:current.businessName,address:current.shopAddress,shop_name:current.shopName,shop_address:current.shopAddress,
        bank_name:current.bankName,account_holder:current.accountHolder,identity_declared:current.identityDemo,accept_terms:true},undefined,'PATCH');
      if (finishRegistration()) navigate('sellerDashboard');
      else setError('Complete each registration step and accept the terms.');
    }catch(e){setError(e instanceof Error?e.message:'Could not save seller information.');}
    finally{setBusy(false);}
  }
  return <SafeAreaView style={ui.root}>
    <Header title="Seller Registration" onBack={() => navigate('home')} />
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.progress}>Step {index + 1} of {steps.length}</Text>
      <Text style={s.heading}>{step.title}</Text>
      {step.fields.map(field => <View key={field.key} style={s.field}><Text style={s.label}>{field.label}</Text><TextInput editable={!busy && field.key!=='email'} accessibilityLabel={field.label} value={values[field.key] || ''} onChangeText={value => setValues(current => ({ ...current, [field.key]: value }))} placeholder={field.placeholder || field.label} style={s.input} autoCapitalize={field.key === 'email' ? 'none' : 'words'} keyboardType={field.key === 'email' ? 'email-address' : 'default'} /></View>)}
      {step.id === 'identity' && <Text style={s.copy}>Confirm that your identity information is accurate. Documents can be submitted for review by the administrator.</Text>}
      {step.id === 'terms' && <Text style={s.copy}>By completing registration, you confirm that the information provided is accurate and agree to the seller terms and conditions.</Text>}
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <GradientButton title={index === steps.length - 1 ? 'Save Seller Information' : 'Continue'} loading={busy} onPress={()=>void next()} />
      {index > 0 && <View style={s.back}><GradientButton title="Previous" onPress={() => { setError(''); setIndex(index - 1); }} /></View>}
      {completed.length > 0 && <Text style={s.saved}>{completed.length} section{completed.length === 1 ? '' : 's'} saved</Text>}
    </ScrollView>
  </SafeAreaView>;
}

const s = StyleSheet.create({ content: { padding: 24, gap: 16 }, progress: { color: '#16824e', fontWeight: '700', textAlign: 'center' }, heading: { color: '#171827', fontSize: 23, fontWeight: '800', textAlign: 'center', marginBottom: 8 }, field: { gap: 8 }, label: { color: '#293443', fontWeight: '600' }, input: { borderWidth: 1, borderColor: '#dce2e8', borderRadius: 12, padding: 14, fontSize: 16 }, copy: { color: '#5e6a79', fontSize: 15, lineHeight: 23 }, error: { color: '#b42346', textAlign: 'center' }, back: { marginTop: 8 }, saved: { textAlign: 'center', color: '#737b87', fontSize: 12 } });
