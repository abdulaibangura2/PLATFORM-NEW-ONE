import { CartProductImage } from '../../components/CartProductImage';
import {Inbox,SalesReport} from '../../components/PlatformPanels';
import {loadSellerAuctions} from '../../api/platform';
import {cloudRequest,apiUrl} from '../../api/cloud';
import { useProductEditor } from '../../api/sellerProducts';
import { useInventorySync, syncSellerInventory } from '../../api/loginAccount';
import { ProfileAvatar } from '../../components/ProfileAvatar';
import React, { useState, useEffect } from 'react';
import { View, Text, Image, Pressable, ScrollView, StyleSheet, ActivityIndicator, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery } from '@tanstack/react-query';
import { useSellerStore } from '../../store/useSellerStore';
import { useAppStore } from '../../store/useAppStore';
import { getSellerOrders, sellerAuctionState, activeSellerAuctions } from '../../api/seller';
import { money, ui } from '../../components/Commerce';
import { SellerSheet } from '../../components/SellerUI';
import { GradientButton } from '../../components/GradientButton';
import { SellerBottomNav } from '../../components/SellerNavigation';
import { useOrders } from '../../api/commerce';
import { colors } from '../../theme';

const tools = [
  { label: 'Products', icon: 'cube-outline' as const, color: '#16824E' },
  { label: 'Auctions', icon: 'hammer-outline' as const, color: '#8654C7' },
  { label: 'Orders', icon: 'receipt-outline' as const, color: '#2683B8' },
  { label: 'Messages', icon: 'chatbubble-ellipses-outline' as const, color: '#C58A19' },
  { label: 'Reports', icon: 'bar-chart-outline' as const, color: '#D76B45' }
];

export function SellerDashboardScreen() {
  useEffect(()=>{void syncSellerInventory();},[]);
  useQuery({queryKey:['seller-auctions'],queryFn:loadSellerAuctions,enabled:!!apiUrl,staleTime:30_000});
  const inventorySync = useInventorySync();
  const { products, auctions, registration } = useSellerStore();
  const { navigate, email } = useAppStore();
  const [section, setSection] = useState<string | null>(null);
  const [showSales, setShowSales] = useState(true);
  const [productSearch, setProductSearch] = useState('');
  const sellerOrders = useOrders('seller');
  const summary = useQuery({
    queryKey: ['seller-summary', email, products.length, auctions.length], enabled: !!apiUrl && !!email, staleTime: 0, refetchInterval: 5000, refetchOnWindowFocus: true,
    queryFn: async () => {
      const report = await cloudRequest('/seller/reports');
      return {
        products: report.products,
        auctions: report.active_auctions,
        orders: Number(report.order_groups)-Number(report.cancelled_groups),
        sales: Number(report.paid_revenue)
      };
    }
  });
  const trackedProducts = products.filter(p => !p.archived).slice().reverse();
  const filteredProducts = trackedProducts.filter(p => (`${p.name} ${p.category}`).toLowerCase().includes(productSearch.trim().toLowerCase()));
  const recentOrders = (sellerOrders.data?.pages.flatMap(page => page.items) ?? []).slice(0, 3);
  const liveAuctions = apiUrl?auctions.filter(a=>a.status==='published'&&a.startsAt<=Date.now()&&a.endsAt>Date.now()):activeSellerAuctions(products, auctions);
  const openSection = (label: string) => {
    if (label === 'Products') navigate('sellerProducts');
    else if (label === 'Auctions') navigate('sellerAuctions');
    else if (label === 'Orders') navigate('sellerOrders');
    else if (label === 'Messages') setSection('Messages');
    else setSection(label);
  };

  return <SafeAreaView style={ui.root}>
    <ScrollView contentContainerStyle={s.content}>
      <View style={s.profileHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Open seller profile" onPress={() => navigate('sellerProfile')} style={s.avatarButton}><ProfileAvatar uri={registration.profilePhoto} name={registration.fullName} size={48} /></Pressable>
        <View style={s.profileCopy}>
          <View style={s.headerActionsRow}>
            <Text numberOfLines={1} style={s.userName}>{registration.fullName}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Open seller orders" onPress={() => navigate('sellerOrders')} style={s.headerAction}><Ionicons name="receipt-outline" size={23} color="#222222" /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Open notifications" onPress={() => navigate('sellerNotifications')} style={s.headerAction}><Ionicons name="notifications-outline" size={23} color="#222222" /></Pressable>
          </View>
          <Text numberOfLines={1} style={s.business}>{registration.businessName || 'Seller'}</Text>
        </View>
      </View>

      <LinearGradient colors={['#0B4F35', '#16824E', '#16824E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.salesCard}>
        <View style={s.salesBrand}><View style={s.salesBrandName}><Text style={s.salesBrandText}>SELLER</Text></View><Ionicons name="radio-outline" size={25} color="#E4F5EB" /></View>
        <Text style={s.salesLabel}>Products sales</Text>
        <View style={s.salesAmountRow}><Pressable accessibilityRole="button" accessibilityLabel={showSales ? 'Hide sales total' : 'Show sales total'} onPress={() => setShowSales(!showSales)} style={s.eyeButton}><Ionicons name={showSales ? 'eye-outline' : 'eye-off-outline'} size={21} color="white" /></Pressable><Text style={s.salesAmount}>{showSales ? summary.data ? `SLE ${summary.data.sales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : summary.isError ? 'Unavailable' : 'Loading...' : '••••••'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Seller settings" onPress={() => setSection('Settings')} style={s.salesSettings}><Ionicons name="settings-outline" size={21} color="#e0f4e5" /></Pressable></View>
        <View style={s.accountRow}><View><Text style={s.accountLabel}>ACCOUNT HOLDER</Text><Text numberOfLines={1} style={s.accountName}>{registration.fullName}</Text></View><Pressable accessibilityRole="button" onPress={() => setSection('Reports')} style={s.reportLink}><Text style={s.reportLinkText}>View report</Text><Ionicons name="chevron-forward" size={20} color="white" /></Pressable></View>
        <Text style={s.salesFootnote}>Paid revenue · excluding unpaid orders and delivery</Text>
      </LinearGradient>

      {inventorySync.loading && products.length === 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 }}><ActivityIndicator color="#16824e" /><Text style={{ color: '#5e6a79' }}>Loading your products...</Text></View>}
      {inventorySync.error !== '' && <Pressable accessibilityRole="button" accessibilityLabel="Retry loading products" onPress={() => void syncSellerInventory()} style={{ padding: 14, backgroundColor: '#fff0f3', borderRadius: 10 }}><Text style={{ color: '#a51d3b' }}>Could not load products. Tap to retry.</Text></Pressable>}
      <View style={s.metrics}>
        <Pressable accessibilityRole="button" onPress={() => navigate('sellerProducts')} style={s.metricCard}><View style={[s.metricIcon, s.metricIconProducts]}><Ionicons name="cube-outline" size={22} color="#16824E" /></View><Text style={s.metricValue}>{inventorySync.loading || inventorySync.error ? '...' : inventorySync.total}</Text><Text style={s.metricLabel}>Products</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => navigate('sellerAuctions')} style={s.metricCard}><View style={[s.metricIcon, s.metricIconAuctions]}><Ionicons name="hammer-outline" size={22} color="#8654C7" /></View><Text style={s.metricValue}>{liveAuctions.length}</Text><Text style={s.metricLabel}>Auctions</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => navigate('sellerOrders')} style={s.metricCard}><View style={[s.metricIcon, s.metricIconOrders]}><Ionicons name="car-outline" size={22} color="#C58A19" /></View><Text style={s.metricValue}>{summary.data?.orders ?? 0}</Text><Text style={s.metricLabel}>Unpaid orders</Text></Pressable>
      </View>

      <View style={s.tools}>{tools.map(item => <Pressable accessibilityRole="button" key={item.label} onPress={() => openSection(item.label)} style={s.tool}><View style={[s.toolIcon, { backgroundColor: `${item.color}18` }]}><Ionicons name={item.icon} size={24} color={item.color} /></View><Text style={s.toolLabel}>{item.label}</Text></Pressable>)}</View>
      <View style={s.quickActions}><Pressable accessibilityRole="button" onPress={() => {useProductEditor.setState({product:null,notice:''});useSellerStore.getState().setProductDraft({name:'',category:'',condition:'',price:'',stock:'',description:'',deliveryFee:'0',images:[],location:''});navigate('addProduct');}} style={s.addButton}><Ionicons name="add" size={24} color="white" /><Text style={s.addText}>Add product</Text></Pressable><Pressable accessibilityRole="button" onPress={() => navigate('createAuction')} style={s.auctionButton}><Text style={s.auctionText}>Auctions</Text></Pressable></View>

      <View style={s.trackingHeading}><Text style={s.trackingTitle}>Product tracking</Text><Pressable accessibilityRole="button" onPress={() => navigate('sellerProducts')} style={s.seeAll}><Text style={s.seeAllText}>See all</Text><Ionicons name="chevron-forward" size={19} color="#0B4F35" /></Pressable></View>
      <View style={s.searchBox}><Ionicons name="search-outline" size={20} color="#858b98" /><TextInput accessibilityLabel="Search products by name or category" placeholder="Search your products" placeholderTextColor="#858b98" value={productSearch} onChangeText={setProductSearch} style={s.searchInput} returnKeyType="search" /></View>
      {filteredProducts.map(product => {const discount=product.discountPercent??0;const customerPrice=Math.round(Math.round(product.price*100)*(100-discount)/100)/100;return <Pressable accessibilityRole="button" key={product.id} onPress={() => navigate('sellerProducts')} style={s.productRow}><CartProductImage uri={product.images[0]} style={s.productImage} /><View style={s.productCopy}><Text numberOfLines={1} style={s.productName}>{product.name}</Text><Text style={s.productMeta}>Customer price: {money(customerPrice)}{discount?` · ${discount}% discount`:''}</Text><Text style={s.productMeta}>{product.category || 'Uncategorized'} · {product.stock} in stock</Text></View><Text style={[s.stockPill, product.stock > 0 ? s.stockGood : s.stockEmpty]}>{product.stock > 0 ? 'Active' : 'Out'}</Text><Ionicons name="chevron-forward" size={17} color="#25A86A" /></Pressable>;})}
      {trackedProducts.length > 0 && filteredProducts.length === 0 && <Text style={s.empty}>No products match your search.</Text>}{trackedProducts.length === 0 && !inventorySync.loading && !inventorySync.error && <Text style={s.empty}>No products yet. Open Products to manage your listings.</Text>}
      <View style={s.orderHeading}><Text style={s.trackingTitle}>Order activity</Text><Pressable accessibilityRole="button" onPress={() => navigate('sellerOrders')} style={s.seeAll}><Text style={s.seeAllText}>See all</Text><Ionicons name="chevron-forward" size={19} color="#0B4F35" /></Pressable></View>
      {sellerOrders.isPending && <Text style={s.empty}>Loading order activity...</Text>}
      {sellerOrders.isError && <Pressable accessibilityRole="button" onPress={() => void sellerOrders.refetch()}><Text style={s.empty}>Could not load orders. Tap to retry.</Text></Pressable>}
      {!sellerOrders.isPending && !sellerOrders.isError && recentOrders.length === 0 && <Text style={s.empty}>No orders yet.</Text>}
      {recentOrders.map((order: any) => {const group = order.sellers?.[0]; const items = group?.items ?? []; const quantity = items.reduce((sum: number, item: any) => sum + Number(item.quantity || 0), 0); const buyer = order.address?.name || 'Customer'; return <Pressable accessibilityRole="button" key={order.id} onPress={() => navigate('sellerOrders')} style={s.orderRow}><View style={s.orderIcon}><Ionicons name="bag-handle-outline" size={22} color="#16824E" /></View><View style={s.productCopy}><Text numberOfLines={1} style={s.productName}>{buyer}</Text><Text numberOfLines={1} style={s.productMeta}>{quantity} {quantity === 1 ? 'item' : 'items'} � ORD-{order.id}</Text></View><Text style={s.orderStatus}>{group?.status || order.status || 'Pending'}</Text></Pressable>;})}
      {liveAuctions.map(auction => <View key={auction.id} style={s.auctionRow}><Ionicons name="hammer-outline" size={19} color="#25A86A" /><View style={s.productCopy}><Text style={s.productName}>{products.find(p => p.id === auction.productId)?.name || 'Auction'}</Text><Text style={s.productMeta}>{money(auction.startingPrice)} � {sellerAuctionState(auction).status}</Text></View></View>)}

    </ScrollView>
    <SellerBottomNav />
    <SellerSheet title={section || ''} visible={section !== null} onClose={() => setSection(null)}>
      {section==='Messages'&&<Inbox/>}{section === 'Reports' && <SalesReport/>}
      {section === 'Settings' && <><Text style={s.sheetTitle}>{registration.businessName || 'Seller account'}</Text><Text style={s.sheetNote}>{registration.email}</Text><GradientButton square title="Edit Seller Information" onPress={() => { setSection(null); navigate('sellerRegistration'); }} /></>}
    </SellerSheet>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: -12, marginBottom: 20 },
  avatarButton: { width: 48, height: 48, borderRadius: 24, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  profileCopy: { flex: 1, minWidth: 0 },
  headerActionsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 4 },
  userName: { flex: 1, minWidth: 0, fontSize: 15, fontWeight: '700', color: '#222222' },
  business: { fontSize: 12, color: '#858b98', marginTop: 4 },
  headerAction: { width: 34, height: 32, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  salesCard: { borderRadius: 20, paddingHorizontal: 17, paddingVertical: 10, minHeight: 156, marginBottom: 15, overflow: 'hidden' },
  salesBrand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  salesBrandName: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  salesBrandText: { color: '#E4F5EB', fontWeight: '800', fontSize: 12, letterSpacing: 2 },
  salesLabel: { color: '#E4F5EB', fontSize: 12, fontWeight: '600', marginTop: 6 },
  salesAmountRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 1 },
  eyeButton: { width: 30, height: 30, borderRadius: 16, backgroundColor: '#ffffff20', alignItems: 'center', justifyContent: 'center' },
  salesAmount: { color: '#FFFFFF', fontSize: 23, fontWeight: '900', flex: 1, letterSpacing: 0.2, includeFontPadding: true },
  salesSettings: { width: 30, height: 30, borderRadius: 16, backgroundColor: '#ffffff20', alignItems: 'center', justifyContent: 'center' },
  accountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 7, borderTopWidth: 1, borderTopColor: '#ffffff25', paddingTop: 6 },
  accountLabel: { color: '#B9DCCB', letterSpacing: 1.2, fontSize: 9, fontWeight: '700' },
  accountName: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', marginTop: 4, maxWidth: 165 },
  reportLink: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  reportLinkText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  salesFootnote: { color: '#B9DCCB', fontSize: 9, fontWeight: '500', marginTop: 6 },
  metrics: { flexDirection: 'row', gap: 10, marginBottom: 22 },
  metricCard: { flex: 1, height: 154, borderRadius: 20, borderWidth: 1, borderColor: '#e8edf0', backgroundColor: 'white', paddingHorizontal: 13, paddingVertical: 14, justifyContent: 'space-between' },
  metricIcon: { width: 49, height: 49, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  metricIconProducts: { backgroundColor: '#EAF5EF' },
  metricIconAuctions: { backgroundColor: '#F2ECFA' },
  metricIconOrders: { backgroundColor: '#FBF3E3' },
  metricValue: { fontSize: 23, fontWeight: '800', color: colors.navy },
  metricLabel: { fontSize: 14, color: '#838792' },
  tools: { flexDirection: 'row', paddingBottom: 20 },
  tool: { flex: 1, minWidth: 0, alignItems: 'center', gap: 7 },
  toolIcon: { width: '80%', maxWidth: 53, aspectRatio: 1, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  toolLabel: { color: colors.muted, fontSize: 10, textAlign: 'center' },
  quickActions: { flexDirection: 'row', gap: 10, marginBottom: 27 },
  addButton: { flex: 1, minHeight: 42, borderRadius: 12, backgroundColor: '#16824e', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  addText: { color: 'white', fontSize: 12, fontWeight: '700' },
  auctionButton: { flex: 1, minHeight: 42, borderRadius: 12, backgroundColor: '#eef8f1', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  auctionText: { color: '#126B46', fontSize: 12, fontWeight: '700' },
  trackingHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  searchBox: { height: 48, borderRadius: 13, backgroundColor: '#f4f5f6', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, marginBottom: 12 },
  searchInput: { flex: 1, padding: 0, fontSize: 14, color: '#222222' },
  trackingTitle: { fontSize: 19, fontWeight: '900', color: colors.navy },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  seeAllText: { fontSize: 12, color: colors.muted },
  productRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'white', borderRadius: 15, padding: 10, marginBottom: 8, borderWidth: 1, borderColor: '#f0f2f4' },
  productImage: { width: 46, height: 46, borderRadius: 10, backgroundColor: '#f1f3f6' },
  productCopy: { flex: 1 },
  productName: { fontSize: 12, fontWeight: '800', color: '#111111' },
  productMeta: { fontSize: 10, color: '#878d98', marginTop: 4 },
  stockPill: { fontSize: 9, fontWeight: '700', paddingVertical: 5, paddingHorizontal: 8, borderRadius: 10, overflow: 'hidden' },
  stockGood: { color: '#111111', backgroundColor: '#e6f5ed' },
  stockEmpty: { color: '#111111', backgroundColor: '#fff0ec' },
  auctionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'white', borderRadius: 13, padding: 12, marginTop: 3, marginBottom: 7 },
  orderHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, marginBottom: 4 },
  orderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#edf0f2' },
  orderIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#edf8f1', alignItems: 'center', justifyContent: 'center' },
  orderStatus: { fontSize: 11, color: '#5d6671', textTransform: 'capitalize' },
  empty: { textAlign: 'center', color: '#858b98', fontSize: 12, padding: 16 },
  sheetTitle: { color: '#111111', fontWeight: '800', fontSize: 17, marginBottom: 12 },
  sheetNote: { color: '#111111', fontSize: 12, lineHeight: 20, marginBottom: 12 }
});
