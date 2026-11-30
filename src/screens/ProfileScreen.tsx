import { ProfileAvatar } from '../components/ProfileAvatar';
import {AddressBook,PreferencesPanel,BidActivity,Inbox,DisputePanel,SavedItems,ProfileDetails} from '../components/PlatformPanels';
import { OrderHistory } from '../components/OrderHistory';
import React from 'react';
import { View, Text, Pressable, ScrollView, Modal, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BottomNav, ui } from '../components/Commerce';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
const groups = [
  { title: 'Shopping & activity', items: [
    { label: 'My Orders', icon: 'bag-handle-outline', detail: 'Track purchases and deliveries' },
    { label: 'Saved Items', icon: 'heart-outline', detail: 'Your favourite finds, in one place' },
    { label: 'My Bids', icon: 'hammer-outline', detail: 'Follow your auction activity' },
    { label: 'Messages', icon: 'chatbubble-ellipses-outline', detail: 'Conversations with sellers' }
  ] },
  { title: 'Account & preferences', items: [
    { label: 'Addresses', icon: 'location-outline', detail: 'Manage your delivery locations' },
    { label: 'Payment Methods', icon: 'card-outline', detail: 'Manage payment preferences' },
    { label: 'Settings', icon: 'settings-outline', detail: 'Personal details and preferences' }
  ] },
  { title: 'Help & support', items: [
    { label: 'Disputes', icon: 'shield-checkmark-outline', detail: 'Review and resolve order issues' },
    { label: 'Help & Support', icon: 'help-circle-outline', detail: 'Find answers to your questions' }
  ] }
] as const;
export function ProfileScreen() {
  const profilePhoto = useAppStore(s => s.profilePhoto);
  const {
    name,
    email,
    navigate,
    profileSection: section,
    setProfileSection: setSection,
    logout
  } = useAppStore();
  const open = (label: string) => {
    setSection(label);
  };
  const close = () => setSection(null);
  return <SafeAreaView style={s.root}>
    <View style={s.pageHeader}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={() => navigate('home')} style={s.headerButton}><Ionicons name="arrow-back" size={22} color="#000000" /></Pressable>
      <Text accessibilityRole="header" style={s.pageTitle}>My profile</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Open notifications" onPress={() => navigate('notifications')} style={s.headerButton}><Ionicons name="notifications-outline" size={22} color="#000000" /></Pressable>
    </View>
    <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
      <View style={s.identityCard}>
        <View style={s.identity}>
          <Pressable accessibilityRole="button" accessibilityLabel="Open profile details" onPress={() => open('Settings')} style={s.avatarFrame}><ProfileAvatar uri={profilePhoto} name={name} size={64} /></Pressable>
          <View style={s.identityText}>
            <Text style={s.buyerLabel}>BUYER ACCOUNT</Text>
            <Text style={s.name}>{name || 'My account'}</Text>
            {email ? <Text style={s.email}>{email}</Text> : null}
          </View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Edit profile" onPress={() => open('Settings')} style={({ pressed }) => [s.editButton, pressed && s.pressed]}>
          <Ionicons name="create-outline" size={17} color="#000000" /><Text style={s.editText}>Edit profile</Text><Ionicons name="chevron-forward" size={16} color="#000000" />
        </Pressable>
      </View>
      {groups.map(group => <View key={group.title} style={s.group}>
        <Text accessibilityRole="header" style={s.groupTitle}>{group.title}</Text>
        <View style={s.menuCard}>{group.items.map((item, index) => <Pressable accessibilityRole="button" accessibilityLabel={item.label} key={item.label} onPress={() => open(item.label)} style={({ pressed }) => [s.menu, index > 0 && s.menuBorder, pressed && s.pressed]}>
          <View style={s.menuIcon}><Ionicons name={item.icon} size={21} color="#000000" /></View>
          <View style={s.menuCopy}><Text style={s.menuLabel}>{item.label}</Text><Text style={s.menuDetail}>{item.detail}</Text></View>
          <Ionicons name="chevron-forward" size={16} color="#000000" />
        </Pressable>)}</View>
      </View>)}
      <Pressable accessibilityRole="button" accessibilityLabel="Log Out" onPress={() => logout()} style={({ pressed }) => [s.logout, pressed && s.pressed]}><Ionicons name="log-out-outline" size={21} color="#000000" /><Text style={s.logoutText}>Log out</Text></Pressable>
    </ScrollView><BottomNav compact="profile" />
  <Modal visible={section !== null} transparent animationType="slide" onRequestClose={close}><KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={s.sheet}><View style={s.sheetHeader}><Text style={[ui.title, {
              flex: 1,
              marginBottom: 0
            }]}>{section}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close profile section" onPress={close} style={s.headerButton}><Ionicons name="close" size={25} color="#000000" /></Pressable></View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{
            paddingBottom: 10
          }}>
    {section==='Messages'&&<Inbox/>}{section==='Disputes'&&<DisputePanel/>}{section === 'My Orders' && <OrderHistory />}
    {section === 'Saved Items' && <SavedItems/>}
    {section === 'My Bids' && <BidActivity/>}
    {section === 'Addresses' && <AddressBook/>}
    {section === 'Payment Methods' && <PreferencesPanel/>}
    {section === 'Help & Support' && <><Text style={s.sectionTitle}>How do I bid?</Text><Text style={s.help}>Open Live Auction, tap Place Bid, and enter at least the minimum amount.</Text><Text style={s.sectionTitle}>Can I pay in this preview?</Text><Text style={s.help}>Payments are deferred. No money is collected or marked as paid.</Text><Text style={s.sectionTitle}>Where are my saved items?</Text><Text style={s.help}>Tap the heart on Product Details, then open Saved Items in your profile.</Text></>}
    {section === 'Settings' && <><ProfileDetails/><PreferencesPanel/></>}
    </ScrollView></View></KeyboardAvoidingView></Modal></SafeAreaView>;
}
const s = StyleSheet.create({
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
  buyerLabel: { fontSize: 10, letterSpacing: 1.2, color: '#54755C', fontWeight: '700', marginBottom: 6 },
  name: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: '#20392C', letterSpacing: -0.3 },
  email: { fontSize: 12, lineHeight: 18, color: '#627568', marginTop: 5 },
  editButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, marginTop: 18, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D7E5D6', paddingVertical: 10 },
  editText: { color: '#116447', fontSize: 13, fontWeight: '700' },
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
  logoutText: { fontSize: 14, fontWeight: '600', color: '#AA453A' },
  overlay: { flex: 1, backgroundColor: '#162C2459', justifyContent: 'center', padding: 20 },
  sheet: { width: '100%', maxWidth: 640, alignSelf: 'center', backgroundColor: 'white', borderRadius: 22, padding: 20, maxHeight: '90%' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  sectionTitle: { fontSize: 14, color: colors.navy, fontWeight: '700' },
  help: { fontSize: 13, lineHeight: 21, color: colors.muted, marginTop: 7, marginBottom: 20 }
});
