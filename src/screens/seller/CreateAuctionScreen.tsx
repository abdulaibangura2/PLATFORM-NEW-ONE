import { apiUrl, cloudRequest } from '../../api/cloud';
import {submissionKey} from '../../api/commerce';
import {loadSellerAuctions} from '../../api/platform';
import {syncSellerInventory} from '../../api/loginAccount';
import { AuctionDatePicker } from '../../components/AuctionDatePicker';
import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, ScrollView, Image, StyleSheet, KeyboardAvoidingView, Platform, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Controller, useForm } from 'react-hook-form';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { Header, ui } from '../../components/Commerce';
import { SellerSheet } from '../../components/SellerUI';
import { GradientButton } from '../../components/GradientButton';
import { AuctionDraft, useSellerStore, validateSellerAuction, parseSellerDate } from '../../store/useSellerStore';
import { useAppStore } from '../../store/useAppStore';
function AuctionInput({ label, value, onChange, onBlur, error, numeric = false, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; onBlur: () => void;
  error?: string; numeric?: boolean; placeholder?: string;
}) {
  const [focused, setFocused] = useState(false);
  return <View style={s.field}>
    <Text style={s.fieldLabel}>{label}</Text>
    <View style={[s.inputBox, focused && s.inputFocused, error && s.inputError]}>
      <Ionicons name={numeric ? 'cash-outline' : 'calendar-outline'} size={20} color={focused ? '#16824e' : '#697586'} />
      <TextInput accessibilityLabel={label} value={numeric ? value.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : value}
        onChangeText={text => onChange(numeric ? text.replace(/,/g, '') : text)}
        onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); onBlur(); }}
        keyboardType={numeric ? 'number-pad' : 'default'} autoCorrect={false} autoCapitalize="none"
        placeholder={placeholder} placeholderTextColor="#798594" style={s.input} />
      {numeric && <Text style={s.currency}>NLE</Text>}
    </View>
    {error ? <Text accessibilityRole="alert" style={s.fieldError}>{error}</Text> : null}
  </View>;
}

function localDateTime(value: number) {
  const date = new Date(value), pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function CreateAuctionScreen() {
  const {
    products,
    auctionDraft,
    setAuctionDraft,
    createAuction
  } = useSellerStore();
  const navigate = useAppStore(s => s.navigate);
  const [choosing, setChoosing] = useState(false),
    [created, setCreated] = useState(false),
    [createdEndAt, setCreatedEndAt] = useState(''),
    [createdStartAt, setCreatedStartAt] = useState(''),
    [startImmediately, setStartImmediately] = useState(!!apiUrl);
  const {
    control,
    handleSubmit,
    watch,
    setValue,
    getValues
  } = useForm<AuctionDraft>({
    mode: 'onBlur',
    defaultValues: auctionDraft
  });
  useEffect(() => {
    const subscription = watch(() => setAuctionDraft(getValues()));
    return () => subscription.unsubscribe();
  }, [watch, setAuctionDraft, getValues]);
  const marketplaceClock=useQuery({queryKey:['marketplace-clock'],queryFn:()=>cloudRequest('/system/time'),enabled:!!apiUrl,refetchInterval:30000,refetchIntervalInBackground:false});
  const clockOffset=marketplaceClock.data?.server_time ? Date.parse(marketplaceClock.data.server_time)-Date.now() : 0;
  const serverNow=Date.now()+clockOffset;
  const startMinimum=serverNow+60000;
  const selectedStart=parseSellerDate(watch('startDate'));
  const endMinimum=Math.max(serverNow+60000,startImmediately||!Number.isFinite(selectedStart)?serverNow+60000:selectedStart+60000);
  const selected = products.find(p => p.id === watch('productId'));
  const queryClient = useQueryClient();
  const [submission,setSubmission]=useState(submissionKey);
  const scheduleFields: {key:'startDate'|'endDate';label:string}[] = [
    {key:'startDate',label:'Start date and time'},
    {key:'endDate',label:'End date and time'}
  ];
  const mutation = useMutation({
    mutationFn: async (values: AuctionDraft) => {
      if(apiUrl) {
        const validation=validateSellerAuction(values,products,serverNow,startImmediately);
        if(validation)throw new Error(validation);
        await cloudRequest('/seller/auctions',{product_id:values.productId,starting_price:values.startingPrice,increment:values.increment,
          starts_at:new Date(startImmediately?serverNow:parseSellerDate(values.startDate)).toISOString(),ends_at:new Date(parseSellerDate(values.endDate)).toISOString(),start_now:startImmediately,submission_key:submission});
        await Promise.all([loadSellerAuctions(),syncSellerInventory(true)]);
        return;
      }
      const error = validateSellerAuction(values, products);
      if (error) throw new Error(error);
      setAuctionDraft(values);
      const result = createAuction();
      if (result) throw new Error(result);
    },
    onSuccess: (_data, values) => {
      setSubmission(submissionKey());
      setCreatedEndAt(values.endDate);
      setCreatedStartAt(startImmediately?'Immediately':values.startDate);
      queryClient.invalidateQueries({
        queryKey: ['seller-summary']
      });
      setCreated(true);
    }
  });
  return <SafeAreaView style={ui.root}><Header title="Create Auction" onBack={() => {
      setAuctionDraft(getValues());
      navigate('sellerDashboard');
    }} /><KeyboardAvoidingView style={{
      flex: 1
    }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    <Text style={s.introTitle}>Set up your auction</Text>{marketplaceClock.data&&<Text style={s.help}>Marketplace time: {new Date(serverNow).toLocaleString()}</Text>}<Text style={s.introCopy}>Choose a product, set your bidding terms, and schedule when bidding opens.</Text>
    <View style={s.section}><Text style={s.sectionTitle}>01  Auction product</Text><Text style={s.sectionCopy}>Select an available item from your inventory.</Text><Pressable accessibilityRole="button" accessibilityLabel="Select auction product" onPress={() => setChoosing(true)} style={s.product}>{selected && <Image source={{
            uri: selected.images[0]
          }} style={s.productImage} />}<View style={{
            flex: 1
          }}><Text style={s.productName}>{selected?.name || 'Choose a product'}</Text><Text style={s.stock}>{selected ? `${selected.stock} available in stock` : 'Tap to select a product'}</Text></View><Ionicons name="chevron-forward" color="#61C78E" size={18} /></Pressable></View>
 <View style={s.section}><Text style={s.sectionTitle}>02  Bidding terms</Text><Text style={s.sectionCopy}>Set the opening bid and the smallest allowed increase.</Text>
 {([{
          key: 'startingPrice',
          label: 'Starting price'
        }, {
          key: 'increment',
          label: 'Minimum bid increment'
        }] as const).map(item => <Controller<AuctionDraft, typeof item.key> key={item.key} control={control} name={item.key} rules={{
          required: 'This field is required',
          validate: v => /^\d+$/.test(v) && Number.isSafeInteger(Number(v)) && Number(v) > 0 || 'Enter a positive whole number'
        }} render={({
          field,
          fieldState
        }) => <AuctionInput numeric label={item.label} value={field.value} onChange={value => { mutation.reset(); field.onChange(value); }} onBlur={field.onBlur} error={fieldState.error?.message} />} />)}
 <Text style={s.help}>Each new bid must increase the current bid by at least your minimum increment.</Text></View>
 <View style={s.section}><Text style={s.sectionTitle}>03  Auction schedule</Text><Text style={s.sectionCopy}>Set the start date and time, then choose when bidding ends.</Text>
 {scheduleFields.map(item => <React.Fragment key={item.key}><Controller<AuctionDraft, typeof item.key> control={control} name={item.key} rules={{
          required: 'This field is required',
          validate: value => item.key==='startDate'&&startImmediately || Number.isFinite(parseSellerDate(value)) || 'Enter a real date and time: YYYY-MM-DD HH:mm'
        }} render={({field,fieldState}) => <><AuctionDatePicker minimum={item.key === 'endDate' ? endMinimum : startMinimum} label={item.label} value={item.key==='startDate'&&startImmediately?localDateTime(serverNow):field.value} onChange={value => { mutation.reset(); if(item.key==='startDate')setStartImmediately(false); field.onChange(value); }} onBlur={field.onBlur} error={fieldState.error?.message} />{item.key==='startDate'&&apiUrl&&!startImmediately&&<Pressable accessibilityRole="button" onPress={()=>setStartImmediately(true)}><Text style={s.scheduleAction}>Start immediately instead</Text></Pressable>}</>} /></React.Fragment>)}<View style={s.timeNote}><Ionicons name="time-outline" size={18} color="#16824e" /><Text style={s.help}>Device local time: {Intl.DateTimeFormat().resolvedOptions().timeZone}. {apiUrl?(startImmediately?'The server starts this auction immediately.':'The server starts bidding at the selected start date and time.'):'The start must be in the future.'} The server enforces the selected end date and time.</Text></View></View>{mutation.error && <Text accessibilityRole="alert" style={s.errorBanner}>{mutation.error.message}</Text>}
 </ScrollView></KeyboardAvoidingView><View style={s.footer}><Text style={s.footerNote}>Review your product, bidding terms, and schedule.</Text><GradientButton square title="Create Auction" loading={mutation.isPending} onPress={handleSubmit(values => mutation.mutate(values))} /></View>
 <SellerSheet title="Select Product" visible={choosing} onClose={() => setChoosing(false)}>{!products.some(p => !p.archived && p.stock > 0) && <View><Text style={s.help}>Add a product with available stock to create an auction.</Text><GradientButton title="Add product" onPress={() => { setChoosing(false); navigate('addProduct'); }} /></View>}{products.filter(p => !p.archived && p.stock > 0).map(p => <Pressable accessibilityRole="radio" accessibilityState={{
        checked: selected?.id === p.id
      }} key={p.id} onPress={() => {
        mutation.reset();
        setValue('productId', p.id, { shouldValidate: true });
        setChoosing(false);
      }} style={s.product}><Image source={{
          uri: p.images[0]
        }} style={s.productImage} /><View style={{
          flex: 1
        }}><Text style={s.productName}>{p.name}</Text><Text style={s.stock}>Stock: {p.stock}</Text></View><Ionicons name={selected?.id === p.id ? 'radio-button-on' : 'radio-button-off'} color="#25A86A" size={22} /></Pressable>)}</SellerSheet>
 <SellerSheet title="Auction Created" visible={created} onClose={() => {
      setCreated(false);
      navigate('sellerDashboard');
    }}><Text style={[s.note, {
        marginBottom: 25
      }]}>{apiUrl?`${createdStartAt==='Immediately'?'Your auction is live now.':`Bidding starts on ${createdStartAt}.`} Bidding ends on ${createdEndAt} (${Intl.DateTimeFormat().resolvedOptions().timeZone}).`:`Your auction is saved. Bidding ends on ${createdEndAt}.`}</Text><GradientButton square title="View My Auctions" onPress={() => {
        setCreated(false);
        navigate('sellerAuctions');
      }} /></SellerSheet>
 </SafeAreaView>;
}
const s = StyleSheet.create({
  content: { padding: 20, paddingBottom: 28, backgroundColor: '#f6f8fa' },
  introTitle: { fontSize: 15, fontWeight: '800', color: '#171827', marginBottom: 8 },
  introCopy: { fontSize: 14, lineHeight: 21, color: '#5e6a79', marginBottom: 24 },
  section: { backgroundColor: 'white', borderWidth: 1, borderColor: '#e5e9ee', borderRadius: 16, padding: 18, marginBottom: 16 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#171827', marginBottom: 7 },
  sectionCopy: { fontSize: 13, lineHeight: 20, color: '#5e6a79', marginBottom: 18 },
  field: { marginBottom: 18 },
  fieldLabel: { fontSize: 14, fontWeight: '600', color: '#293443', marginBottom: 9 },
  scheduleAction: { color: '#16824e', fontSize: 13, fontWeight: '700', paddingVertical: 10 },
  inputBox: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#dce2e8', borderRadius: 10, backgroundColor: '#fbfcfd', paddingHorizontal: 12 },
  inputFocused: { borderColor: '#16824e', backgroundColor: '#f5fbf7' },
  inputError: { borderColor: '#c72b56' },
  input: { flex: 1, minWidth: 0, minHeight: 54, fontSize: 16, color: '#171827', paddingVertical: 12 },
  currency: { fontSize: 12, fontWeight: '700', color: '#697586' },
  fieldError: { color: '#b42346', fontSize: 12, lineHeight: 18, marginTop: 6 },
  help: { color: '#5e6a79', fontSize: 12, lineHeight: 19, flexShrink: 1 },
  timeNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: 10, backgroundColor: '#edf7f1' },
  errorBanner: { color: '#a51d3b', backgroundColor: '#fff0f3', padding: 14, borderRadius: 10, fontSize: 13, lineHeight: 20 },
  footer: { backgroundColor: 'white', borderTopWidth: 1, borderTopColor: '#e5e9ee', paddingHorizontal: 20, paddingVertical: 14 },
  footerNote: { fontSize: 12, color: '#5e6a79', textAlign: 'center', marginBottom: 12 },
  product: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 12
  },
  productImage: {
    height: 64,
    width: 64,
    borderRadius: 10
  },
  productName: {
    color: '#111111',
    fontSize: 15,
    fontWeight: '700'
  },
  stock: {
    color: '#111111',
    fontSize: 12,
    marginTop: 5
  },
  note: {
    fontSize: 11,
    color: '#111111',
    lineHeight: 19
  }
});
