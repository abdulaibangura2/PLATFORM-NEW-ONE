import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { phoneCountries } from '../data/phoneCountries';

export function RegistrationPhoneField({ value, onChange, onBlur, error, seller }: {
  value: string; onChange: (value: string) => void; onBlur: () => void; error?: string; seller: boolean;
}) {
  const [country, setCountry] = useState(phoneCountries.find(c => c.id === 'SL')!);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const results = useMemo(() => {
    const query = search.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return phoneCountries.filter(c => `${c.name} ${c.id} ${c.code}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(query));
  }, [search]);
  const local = value.startsWith(country.code) ? value.slice(country.code.length).trimStart() : value;
  return <View>
    <Text style={s.label}>Phone number</Text>
    <View style={[s.field, !!error && s.invalid]}>
      <Pressable style={s.prefix} accessibilityRole="button" accessibilityLabel={`Choose country: ${country.name}, ${country.code}`} accessibilityState={{ expanded: open }} onPress={() => { setSearch(''); setOpen(true); }}>
        <Text style={s.code}>{country.code}</Text><Ionicons name="chevron-down" size={17} color="#26344e" />
      </Pressable>
      <TextInput style={s.input} accessibilityLabel="Phone number" placeholder="Enter your phone number" placeholderTextColor="#8a94a5" keyboardType="phone-pad" autoCorrect={false} autoCapitalize="none" value={local} onBlur={onBlur} onChangeText={text => {
        let digits = text.replace(/\D/g, '');
        if (text.trim().startsWith(country.code)) digits = digits.slice(country.code.length - 1);
        onChange(`${country.code} ${digits}`);
      }} />
    </View>
    {seller && country.id !== 'SL' && <Text style={s.notice}>Seller registration currently requires a Sierra Leone (+232) phone number.</Text>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <SafeAreaView style={s.overlay}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.keyboard}>
        <View style={s.sheet} accessibilityViewIsModal>
          <View style={s.header}><View style={s.headingCopy}><Text style={s.title}>Choose country</Text><Text style={s.subtitle}>Search by name or calling code</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close country selector" style={s.close} onPress={() => setOpen(false)}><Ionicons name="close" size={23} color="#26344e" /></Pressable></View>
          <View style={s.search}><Ionicons name="search-outline" size={20} color="#758198" /><TextInput style={s.searchInput} accessibilityLabel="Search countries or calling codes" placeholder="Country or code, e.g. Ghana or +233" placeholderTextColor="#8a94a5" value={search} onChangeText={setSearch} autoCorrect={false} autoCapitalize="none" />{search !== '' && <Pressable accessibilityRole="button" accessibilityLabel="Clear country search" onPress={() => setSearch('')}><Ionicons name="close-circle" size={20} color="#758198" /></Pressable>}</View>
          <Text style={s.count}>{results.length} countries and territories</Text>
          <FlatList data={results} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled" initialNumToRender={16} ListEmptyComponent={<Text style={s.empty}>No countries found. Try another name or code.</Text>} renderItem={({ item }) => <Pressable accessibilityRole="radio" accessibilityState={{ checked: country.id === item.id }} accessibilityLabel={`${item.name}, ${item.code}`} style={[s.row, country.id === item.id && s.selected]} onPress={() => { setCountry(item); onChange(`${item.code} ${local}`); setOpen(false); }}><View style={s.badge}><Text style={s.badgeText}>{item.id}</Text></View><Text style={s.name}>{item.name}</Text><Text style={s.dial}>{item.code}</Text><Ionicons name={country.id === item.id ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={country.id === item.id ? '#16824e' : '#cbd5e1'} /></Pressable>} />
        </View>
      </KeyboardAvoidingView></SafeAreaView>
    </Modal>
  </View>;
}

const s = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '600', color: '#171827', marginBottom: 8 },
  field: { flexDirection: 'row', borderWidth: 1, borderColor: '#cdd8e5', borderRadius: 12, backgroundColor: '#FAFCFB', overflow: 'hidden', minHeight: 54 },
  invalid: { borderColor: '#c72b56' },
  prefix: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, borderRightWidth: 1, borderRightColor: '#cdd8e5' },
  code: { fontSize: 17, fontWeight: '400', color: '#26344e' },
  input: { flex: 1, minWidth: 0, padding: 14, fontSize: 16, color: '#26344e' },
  error: { color: '#c72b56', fontSize: 14, marginTop: 5 },
  notice: { color: '#665329', fontSize: 12, lineHeight: 18, marginTop: 7 },
  overlay: { flex: 1, backgroundColor: '#15223866', justifyContent: 'center', padding: 20 },
  keyboard: { width: '100%', maxWidth: 500, alignSelf: 'center', flex: 1, justifyContent: 'center' },
  sheet: { maxHeight: '85%', backgroundColor: '#fff', borderRadius: 24, padding: 18, overflow: 'hidden', flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  headingCopy: { flex: 1 }, title: { fontSize: 21, fontWeight: '700', color: '#172543' },
  subtitle: { fontSize: 13, color: '#758198', marginTop: 5 },
  close: { padding: 10, backgroundColor: '#f3f5f8', borderRadius: 22 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderColor: '#dce3ec', borderRadius: 12, paddingHorizontal: 12, minHeight: 48, backgroundColor: '#f8fafc' },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 12, fontSize: 14, color: '#172543' },
  count: { fontSize: 12, color: '#758198', marginVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, paddingHorizontal: 8, minHeight: 58, borderBottomWidth: 1, borderBottomColor: '#f0f3f7', borderRadius: 10 },
  selected: { backgroundColor: '#f0f8f4' },
  badge: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#edf1f6', alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 12, fontWeight: '600', color: '#53647d' },
  name: { flex: 1, fontSize: 14, color: '#26344e' },
  dial: { fontSize: 14, color: '#53647d' },
  empty: { paddingVertical: 30, textAlign: 'center', color: '#758198' }
});
