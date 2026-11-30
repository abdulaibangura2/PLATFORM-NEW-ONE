import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppStore, Screen } from '../store/useAppStore';
import { colors } from '../theme';
export function SellerListHeader({
  title
}: {
  title: string;
}) {
  const navigate = useAppStore(s => s.navigate);
  return <View style={s.header}><Pressable accessibilityRole="button" accessibilityLabel="Back to seller dashboard" hitSlop={10} onPress={() => navigate('sellerDashboard')}><Ionicons name="chevron-back" size={26} color={colors.navy} /></Pressable><Text style={s.title}>{title}</Text><Pressable accessibilityRole="button" onPress={() => navigate('createAuction')} style={s.create}><Text style={s.createText}>+ Create Auction</Text></Pressable></View>;
}
export function SellerBottomNav() {
  const navigate = useAppStore(s => s.navigate);
  const screen = useAppStore(s => s.screen);
  const active = screen === 'sellerProfile' ? 'Profile' : screen === 'sellerProducts' || screen === 'addProduct' ? 'Products' : screen === 'sellerOrders' ? 'Orders' : 'Home';
  const items: [string, keyof typeof Ionicons.glyphMap, Screen][] = [['Home', active === 'Home' ? 'home' : 'home-outline', 'sellerDashboard'], ['Products', 'cube-outline', 'sellerProducts'], ['Orders', 'receipt-outline', 'sellerOrders'], ['Profile', 'person-outline', 'sellerProfile']];
  return <View style={s.nav}>{items.map(([label, icon, route]) => <Pressable accessibilityRole="tab" accessibilityState={{
      selected: label === active
      }} key={label} onPress={() => navigate(route)} style={({ pressed }) => [s.navItem, pressed && s.navPressed]}><Ionicons name={icon} size={21} color={screen === 'sellerProfile' ? '#000000' : label === active ? colors.pink : '#aeb3bd'} /><Text style={[s.navLabel, label === active && {
        color: colors.pink,
        fontWeight: '700'
      }]}>{label}</Text></Pressable>)}</View>;
}
const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 18
  },
  title: {
    flex: 1,
    color: colors.navy,
    fontWeight: '800',
    fontSize: 18
  },
  create: {
    backgroundColor: '#E4F5EB',
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderRadius: 16
  },
  createText: {
    fontSize: 10,
    color: '#111111',
    fontWeight: '700'
  },
  nav: {
    flexDirection: 'row',
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: '#f0f1f3',
    backgroundColor: 'white'
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    borderRadius: 8,
    paddingVertical: 2
  },
  navPressed: { backgroundColor: '#e8f5ed' },
  navLabel: {
    fontSize: 9,
    color: '#a1a6b0'
  }
});
