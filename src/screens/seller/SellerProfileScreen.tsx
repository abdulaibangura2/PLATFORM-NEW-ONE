import { decimalMoney } from '../../api/money';
import {PreferencesPanel,DisputePanel} from '../../components/PlatformPanels';
import {Alert} from 'react-native';
import { cloudRequest } from '../../api/cloud';
import { ProfileAvatar } from '../../components/ProfileAvatar';
import { useQuery } from '@tanstack/react-query';
import { getSellerNotifications } from '../../api/seller';
import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Controller, useForm } from 'react-hook-form';
import { useSellerStore, SellerRegistration } from '../../store/useSellerStore';
import { useAppStore } from '../../store/useAppStore';
import { SellerBottomNav } from '../../components/SellerNavigation';
import { SellerSheet, SellerInput } from '../../components/SellerUI';
import { GradientButton } from '../../components/GradientButton';
const groups = [
  { title: 'Manage your business', items: [
    { label: 'My Products', icon: 'cube-outline', detail: 'Manage listings, prices and stock' },
    { label: 'My Auctions', icon: 'hammer-outline', detail: 'Create and manage your auctions' },
    { label: 'Orders', icon: 'bag-handle-outline', detail: 'Track orders and fulfilment' },
    { label: 'Commissions', icon: 'wallet-outline', detail: 'View commissions and seller earnings' }
  ] },
  { title: 'Account & preferences', items: [
    { label: 'Business Information', icon: 'business-outline', detail: 'Your business and shop details' },
    { label: 'Settings', icon: 'settings-outline', detail: 'Manage your preferences' }
  ] },
  { title: 'Help & support', items: [
    { label: 'Disputes', icon: 'shield-checkmark-outline', detail: 'Review and resolve order issues' },
    { label: 'Help & Support', icon: 'headset-outline', detail: 'Get help with selling' }
  ] }
] as const;

type BusinessValues = Pick<SellerRegistration, 'fullName' | 'email' | 'businessName' | 'shopName' | 'shopAddress'>;
export function SellerProfileScreen() {
  const profilePhoto = useSellerStore(s => s.registration.profilePhoto);
  const {
    registration,
    saveSection,
    readNotices
  } = useSellerStore();
  const {
    navigate,
    logout
  } = useAppStore();
  const [section, setSection] = useState<string | null>(null);
  const commissions=useQuery({queryKey:['seller-commissions',registration.email],enabled:section==='Commissions',queryFn:()=>cloudRequest('/seller/commissions')});
  const notifications = useQuery({
    queryKey: ['seller-notifications'],
    queryFn: ()=>getSellerNotifications(),
    enabled: section === 'Notifications'
  });
  const {
    control,
    handleSubmit,
    reset
  } = useForm<BusinessValues>({
    defaultValues: registration
  });
  function open(label: string) {
    if (label === 'My Products') navigate('sellerProducts');else if (label === 'My Auctions') navigate('sellerAuctions');else if (label === 'Orders') navigate('sellerOrders');else {
      if (label === 'Business Information') reset(registration);
      setSection(label);
    }
  }
  return <SafeAreaView style={s.root}>
    <View style={s.pageHeader}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to seller dashboard" onPress={() => navigate('sellerDashboard')} style={s.headerButton}><Ionicons name="arrow-back" size={22} color="#000000" /></Pressable>
      <Text accessibilityRole="header" style={s.pageTitle}>Seller profile</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Open seller notifications" onPress={() => navigate('sellerNotifications')} style={s.headerButton}><Ionicons name="notifications-outline" size={22} color="#000000" />{notifications.data?.some(n => !readNotices.includes(n.id)) && <View style={s.dot} />}</Pressable>
    </View>
    <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
      <View style={s.identityCard}>
        <View style={s.identity}>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit business information" onPress={() => open('Business Information')} style={s.avatarFrame}><ProfileAvatar uri={profilePhoto} name={registration.fullName} size={64} /></Pressable>
          <View style={s.identityText}>
            <Text style={s.role}>SELLER ACCOUNT</Text>
            <Text style={s.name}>{registration.fullName || 'My account'}</Text>
            {registration.email ? <Text style={s.email}>{registration.email}</Text> : null}
          </View>
        </View>
        {(registration.shopName || registration.businessName) ? <View style={s.shop}><Ionicons name="storefront-outline" size={18} color="#000000" /><Text style={s.shopName}>{registration.shopName || registration.businessName}</Text></View> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Edit business profile" onPress={() => open('Business Information')} style={({ pressed }) => [s.editButton, pressed && s.pressed]}><Ionicons name="create-outline" size={17} color="#000000" /><Text style={s.editText}>Edit business profile</Text><Ionicons name="chevron-forward" size={16} color="#000000" /></Pressable>
      </View>
      {groups.map(group => <View key={group.title} style={s.group}>
        <Text accessibilityRole="header" style={s.groupTitle}>{group.title}</Text>
        <View style={s.menuCard}>{group.items.map((item, index) => <Pressable accessibilityRole="button" accessibilityLabel={item.label} key={item.label} onPress={() => open(item.label)} style={({ pressed }) => [s.menu, index > 0 && s.menuBorder, pressed && s.pressed]}>
          <View style={s.menuIcon}><Ionicons name={item.icon} size={21} color="#000000" /></View>
          <View style={s.menuCopy}><Text style={s.menuLabel}>{item.label}</Text><Text style={s.menuDetail}>{item.detail}</Text></View>
          <Ionicons name="chevron-forward" size={16} color="#000000" />
        </Pressable>)}</View>
      </View>)}
      <Pressable accessibilityRole="button" accessibilityLabel="Log Out" onPress={logout} style={({ pressed }) => [s.logout, pressed && s.pressed]}><Ionicons name="log-out-outline" size={21} color="#000000" /><Text style={s.logoutLabel}>Log out</Text></Pressable>
    </ScrollView><SellerBottomNav />
 <SellerSheet title={section || ''} visible={section !== null} onClose={() => setSection(null)}>
 {section === 'Business Information' && <>{([{
          key: 'fullName',
          label: 'Full name'
        }, {
          key: 'email',
          label: 'Email address'
        }, {
          key: 'businessName',
          label: 'Business name'
        }, {
          key: 'shopName',
          label: 'Shop name'
        }, {
          key: 'shopAddress',
          label: 'Shop address'
        }] as const).map(item => <Controller<BusinessValues, typeof item.key> key={item.key} control={control} name={item.key} rules={{
          required: 'This field is required',
          validate: v => v.trim().length > 0 || 'This field is required',
          ...(item.key === 'email' ? {
            pattern: {
              value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
              message: 'Enter a valid email address'
            }
          } : {})
        }} render={({
          field,
          fieldState
        }) => <SellerInput label={item.label} labelStyle={s.businessLabel} inputStyle={s.businessInput} containerStyle={s.businessField} value={field.value || ''} onChange={item.key==='email'?()=>{}:field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />} />)}<GradientButton square title="Save Business Information" onPress={handleSubmit(async values => {
          try{
          await cloudRequest('/me',{name:values.fullName.trim()},undefined,'PATCH');
          await cloudRequest('/seller/profile',{business_name:values.businessName.trim(),address:values.shopAddress.trim(),shop_name:values.shopName.trim(),shop_address:values.shopAddress.trim()},undefined,'PATCH');
          saveSection('personal', {
            fullName: values.fullName.trim(),
            email: values.email.trim()
          });
          saveSection('business', { businessName: values.businessName.trim() });
          saveSection('shop', { shopName: values.shopName.trim(), shopAddress: values.shopAddress.trim() });
          setSection(null);
          }catch(e){Alert.alert('Could not save',e instanceof Error?e.message:'Please retry.');}
        })} /></>}
 {section === 'Commissions' && <View style={{gap:16}}><Text style={s.note}>A clear view of your recorded earnings and platform fees.</Text>{commissions.isPending?<Text style={s.note}>Loading commissions...</Text>:commissions.isError?<Pressable accessibilityRole="button" onPress={()=>commissions.refetch()}><Text style={s.note}>Could not load commissions. Tap to retry.</Text></Pressable>:commissions.data&&<>
 <View style={s.earningsCard}><View style={{flexDirection:'row',alignItems:'center',gap:8}}><Ionicons name="wallet-outline" size={21} color="#D6EBDE"/><Text style={s.earningsLabel}>YOUR RECORDED EARNINGS</Text></View><Text style={s.earningsValue}>SLE {decimalMoney(commissions.data.seller_earnings)}</Text><Text style={s.earningsCaption}>Seller share from recorded paid orders</Text></View>
 <View style={s.breakdown}><Text style={s.sectionTitle}>Commission breakdown</Text><View style={s.breakdownRow}><Text style={s.breakdownLabel}>Platform rate</Text><Text style={s.breakdownValue}>{Number(commissions.data.commission_percent)}%</Text></View><View style={s.breakdownRow}><Text style={s.breakdownLabel}>Platform commission</Text><Text style={s.breakdownValue}>SLE {decimalMoney(commissions.data.commission_earned)}</Text></View><View style={s.breakdownRow}><Text style={s.breakdownLabel}>Your share</Text><Text style={s.breakdownValue}>{100-Number(commissions.data.commission_percent)}%</Text></View></View>
 <View style={s.commissionNote}><Ionicons name="information-circle-outline" size={21} color="#627568"/><Text style={{flex:1,color:'#627568',fontSize:12,lineHeight:19}}>{commissions.data.payment_mode==='simulation'?'Payments are simulated. ':''}These amounts record paid orders and commissions. They are not a payout or a transfer of funds.</Text></View></>}</View>}

 {section==='Disputes'&&<DisputePanel role='seller'/>}{section === 'Settings' && <PreferencesPanel/>}
 {section === 'Help & Support' && <><Text style={s.sectionTitle}>How do I manage products?</Text><Text style={s.note}>Open My Products, then tap a product to update its price and stock.</Text><Text style={s.sectionTitle}>Where are my auctions?</Text><Text style={s.note}>My Auctions lists your stored auctions. Create Auction reserves one unit and sets the bidding schedule.</Text><Text style={s.sectionTitle}>Are notifications live?</Text><Text style={s.note}>Notifications and conversations load stored activity and refresh while open.</Text></>}
 {section === 'Log Out' && <><Text style={s.note}>Log out and clear your local seller information, drafts, preferences, and activity?</Text><GradientButton square title="Log Out" onPress={logout} /></>}
 </SellerSheet></SafeAreaView>;
}
const s = StyleSheet.create({
  earningsCard: {backgroundColor:'#164F38',borderRadius:20,padding:22,gap:12},
  earningsLabel: {color:'#D6EBDE',fontSize:10,fontWeight:'700',letterSpacing:1,flexShrink:1},
  earningsValue: {color:'#FFFFFF',fontSize:30,fontWeight:'700'},
  earningsCaption: {color:'#C2DDCC',fontSize:12,lineHeight:18},
  breakdown: {backgroundColor:'#F7F9F6',borderRadius:18,padding:18,borderWidth:1,borderColor:'#E5ECE3'},
  breakdownRow: {flexDirection:'row',justifyContent:'space-between',gap:12,paddingVertical:13,borderTopWidth:1,borderTopColor:'#E5ECE3'},
  breakdownLabel: {flex:1,color:'#627568',fontSize:13},
  breakdownValue: {color:'#20392C',fontSize:13,fontWeight:'700',flexShrink:1},
  commissionNote: {flexDirection:'row',gap:10,padding:14,borderRadius:14,backgroundColor:'#F0F5EF'},
  root: { flex: 1, backgroundColor: '#F6F8F5' },
  scroll: { flex: 1 },
  pageHeader: { width: '100%', maxWidth: 720, alignSelf: 'center', minHeight: 64, paddingHorizontal: 18, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  pageTitle: { color: '#20392C', fontSize: 17, fontWeight: '700' },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28 },
  identityCard: { backgroundColor: '#EAF2E9', borderWidth: 1, borderColor: '#DCE8DB', borderRadius: 22, padding: 18, marginBottom: 26 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  identityText: { flex: 1, minWidth: 0 },
  avatarFrame: { height: 72, width: 72, borderRadius: 36, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#D7E5D6' },
  role: { fontSize: 10, letterSpacing: 1.2, color: '#54755C', fontWeight: '700', marginBottom: 6 },
  name: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: '#20392C', letterSpacing: -0.3 },
  email: { fontSize: 12, lineHeight: 18, color: '#627568', marginTop: 5 },
  shop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#D7E5D6' },
  shopName: { flex: 1, fontSize: 13, lineHeight: 20, fontWeight: '600', color: '#365540' },
  editButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, marginTop: 18, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D7E5D6', paddingVertical: 10, paddingHorizontal: 8 },
  editText: { flexShrink: 1, color: '#116447', fontSize: 13, fontWeight: '700' },
  group: { marginBottom: 22 },
  groupTitle: { color: '#617367', fontSize: 12, fontWeight: '600', letterSpacing: 0.4, marginBottom: 10, marginLeft: 4 },
  menuCard: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E7EDE5', borderRadius: 18, overflow: 'hidden' },
  menu: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14, minHeight: 72 },
  menuBorder: { borderTopWidth: 1, borderTopColor: '#F0F3EE' },
  menuIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#F0F6EF', alignItems: 'center', justifyContent: 'center' },
  menuCopy: { flex: 1 },
  menuLabel: { fontSize: 14, lineHeight: 20, color: '#20392C', fontWeight: '600' },
  menuDetail: { fontSize: 11, lineHeight: 16, color: '#7B887F', marginTop: 3 },
  pressed: { opacity: 0.65 },
  logout: { minHeight: 50, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9E5E0' },
  logoutLabel: { fontSize: 14, fontWeight: '600', color: '#AA453A' },
  dot: { position: 'absolute', top: 8, right: 9, width: 6, height: 6, borderRadius: 4, backgroundColor: '#16824e' },
  businessField: { marginBottom: 18 },
  businessLabel: { fontSize: 13, fontWeight: '600', color: '#20392C', marginBottom: 8 },
  businessInput: { minHeight: 50, borderWidth: 1, borderColor: '#DDE6DC', borderBottomColor: '#DDE6DC', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#FFFFFF', fontSize: 14, color: '#20392C' },
  sectionTitle: { fontSize: 14, color: '#20392C', fontWeight: '700', marginBottom: 12 },
  note: { fontSize: 13, color: '#627568', lineHeight: 21, marginBottom: 20 }
});
