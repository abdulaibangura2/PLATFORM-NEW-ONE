import { ProfileAvatar } from '../components/ProfileAvatar';
import { CartProductImage } from '../components/CartProductImage';
import {BidActivity,SavedItems} from '../components/PlatformPanels';
import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, Pressable, Image, ImageBackground, ScrollView, ActivityIndicator, Animated, Easing } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useProducts } from '../components/Commerce';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
import { useSellerStore } from '../store/useSellerStore';
import { GradientButton } from '../components/GradientButton';
const categories = [{
  name: 'All',
  icon: 'grid-outline',
  color: '#ffffff',
  iconColor: '#4f759d'
}, {
  name: 'Electronics',
  icon: 'laptop-outline',
  color: '#ffffff',
  iconColor: '#15825a'
}, {
  name: 'Fashion',
  icon: 'bag-handle-outline',
  color: '#ffffff',
  iconColor: '#a14ba0'
}, {
  name: 'Jewelry',
  icon: 'diamond-outline',
  color: '#ffffff',
  iconColor: '#179c84'
}, {
  name: 'Watches',
  icon: 'watch-outline',
  color: '#ffffff',
  iconColor: '#287db4'
}, {
  name: 'Furniture',
  icon: 'desktop-outline',
  color: '#ffffff',
  iconColor: '#d99120'
}] as const;
const tabs = [{
  name: 'Home',
  icon: 'home'
}, {
  name: 'Search',
  icon: 'search-outline'
}, {
  name: 'Bids',
  icon: 'hammer-outline'
}, {
  name: 'Saved',
  icon: 'heart-outline'
}, {
  name: 'Profile',
  icon: 'person-outline'
}] as const;
export function HomeScreen() {
  const profilePhoto = useAppStore(s => s.profilePhoto);
  const {
    category,
    setCategory,
    tab,
    setTab,
    navigate,
    name,
    openProduct,
    favorites,
    toggleFavorite
  } = useAppStore();
  const [search, setSearch] = useState('');
  const sellerName = useSellerStore(state => state.registration.fullName);
  const sellerProducts = useSellerStore(state => state.products);
  const {
    data = [],
    isPending,
    isError,
    refetch, fetchNextPage, hasNextPage, isFetchingNextPage
  } = useProducts(search, category);
  const filtered = data;
  return <SafeAreaView style={s.root}><ScrollView contentContainerStyle={s.content}><View style={s.customerHeader}><Pressable accessibilityRole="button" accessibilityLabel="Open your profile" onPress={() => navigate('profile')}><ProfileAvatar uri={profilePhoto} name={name} size={44} /></Pressable><Text numberOfLines={1} style={s.userName}>{name}</Text><View style={s.headerActions}><Pressable accessibilityRole="button" accessibilityLabel="Open cart" onPress={() => navigate('cart')} style={s.headerAction}><Ionicons name="cart-outline" size={23} color={colors.navy} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Open notifications" onPress={() => navigate('notifications')} style={s.headerAction}><Ionicons name="notifications-outline" size={24} color={colors.navy} /></Pressable></View></View><View style={s.search}><Ionicons name="search" size={19} color={colors.navy} /><TextInput accessibilityLabel="Search products" placeholder="Search for anything..." placeholderTextColor={colors.muted} style={s.searchInput} value={search} onChangeText={setSearch} onFocus={() => setTab('Search')} /></View>{tab === 'Home' || tab === 'Search' ? <><ImageBackground source={{ uri: 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1200&q=85' }} resizeMode="cover" style={s.banner} imageStyle={s.bannerImage}><LinearGradient colors={['rgba(8, 55, 37, 0.80)', 'rgba(8, 55, 37, 0.45)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.bannerOverlay}><View style={s.bannerCopy}><Text style={s.bannerEyebrow}>THE CURATED EDIT</Text><Text style={s.bannerTitle}>{'Auctions Worth\nExploring'}</Text><Text style={s.bannerSub}>Discover your next treasure</Text><Pressable accessibilityRole="button" accessibilityLabel="Explore auctions" onPress={() => navigate('auction')} style={({ pressed }) => [s.bannerButton, pressed && s.bannerButtonPressed]}><Text style={s.bannerButtonText}>Explore auctions</Text><Ionicons name="chevron-forward" size={24} color="#16824e" /></Pressable></View></LinearGradient></ImageBackground><View style={s.categories}>{categories.map(c => <Pressable key={c.name} accessibilityRole="button" accessibilityState={{
            selected: category === c.name
          }} onPress={() => setCategory(c.name)} style={s.category}><View style={[s.categoryIcon, {
              backgroundColor: c.color
            }, category === c.name && s.activeCategory]}><Ionicons name={c.icon} size={30} color={c.iconColor} /></View><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[s.categoryText, category === c.name && {
              color: colors.navy,
              fontWeight: '700'
            }]}>{c.name}</Text></Pressable>)}</View><View style={s.section}><View><Text style={s.sectionTitle}>Popular</Text><Text style={s.sectionSubtitle}>Explore the featured collection</Text></View><Pressable accessibilityRole="button" accessibilityLabel="See all products" onPress={() => navigate('search')} hitSlop={8}><Text style={s.seeAll}>See all</Text></Pressable></View>{isPending && filtered.length === 0 ? <ActivityIndicator color={colors.pink} /> : isError && filtered.length === 0 ? <Pressable onPress={() => refetch()}><Text style={s.empty}>Could not load products. Tap to retry.</Text></Pressable> : <View style={s.grid}>{filtered.map(p => <View key={p.id} style={s.card}><Pressable accessibilityRole="button" accessibilityLabel={`View ${p.name}`} onPress={() => openProduct(p.id, 'home')}><View style={s.productImageWrap}><CartProductImage uri={p.image} style={s.productImage} /></View><View style={s.productDetails}><Text numberOfLines={1} style={s.productName}>{p.name}</Text><Text numberOfLines={1} style={s.sellerName}>Seller: {p.sellerName || (sellerProducts.some(item => item.id === p.id) ? sellerName : 'Demo store')}</Text><Text style={s.price}>NLE {p.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>{p.originalPrice != null && p.originalPrice > p.amount && <View style={s.discountRow}><Text style={s.originalPrice}>NLE {p.originalPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text><Text style={s.discountBadge}>-{Math.round((1 - p.amount / p.originalPrice) * 100)}%</Text></View>}</View></Pressable><FavoriteButton productId={p.id} productName={p.name} saved={favorites.includes(p.id)} onToggle={toggleFavorite} /></View>)}</View>}{hasNextPage && <Pressable disabled={isFetchingNextPage} onPress={() => fetchNextPage()}><Text style={s.empty}>{isFetchingNextPage ? 'Loading...' : 'Load more products'}</Text></Pressable>}{!isPending && !isError && filtered.length === 0 && <Text style={s.empty}>No products found. Try another search or category.</Text>}</> : tab === 'Saved' ? <View style={s.savedPanel}><Text style={s.sectionTitle}>Saved Items</Text><SavedItems /></View> : <View style={s.panel}><Ionicons name={tab === 'Bids' ? 'hammer-outline' : 'person-circle-outline'} size={55} color={colors.pink} /><Text style={s.sectionTitle}>{tab === 'Bids' ? 'Your bids' : name || 'Your profile'}</Text>{tab==='Bids'&&<BidActivity/>}<Text style={s.empty}>{tab === 'Bids' ? 'Explore auctions and view your stored bidding activity.' : name ? 'Your account is ready.' : 'Create an account to start your auction journey.'}</Text><GradientButton title={tab === 'Bids' ? 'Explore auctions' : 'Create account'} onPress={() => tab === 'Bids' ? navigate('auction') : navigate('profile')} /></View>}</ScrollView><View style={s.nav}>{tabs.map(t => <Pressable accessibilityRole="tab" accessibilityState={{
        selected: tab === t.name
      }} key={t.name} onPress={() => setTab(t.name)} style={[s.navItem, tab === t.name && s.navSelected]}><Ionicons name={t.icon} size={21} color={tab === t.name ? colors.pink : '#aeb3bd'} /><Text style={[s.navText, tab === t.name && {
          color: colors.pink,
          fontWeight: '700'
        }]}>{t.name}</Text></Pressable>)}</View></SafeAreaView>;
}

function FavoriteButton({ productId, productName, saved, onToggle }: {
  productId: string;
  productName: string;
  saved: boolean;
  onToggle: (id: string) => void;
}) {
  const shake = React.useRef(new Animated.Value(0)).current;
  const rotate = shake.interpolate({ inputRange: [-1, 1], outputRange: ['-14deg', '14deg'] });

  const handlePress = () => {
    if (!saved) {
      shake.stopAnimation();
      shake.setValue(0);
      Animated.sequence([
        Animated.timing(shake, { toValue: -1, duration: 45, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 1, duration: 90, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(shake, { toValue: -1, duration: 90, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 1, duration: 90, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 0, duration: 45, easing: Easing.linear, useNativeDriver: true })
      ]).start();
    }
    onToggle(productId);
  };

  return <Pressable accessibilityRole="button" accessibilityLabel={`${saved ? 'Unsave' : 'Save'} ${productName}`} accessibilityState={{ selected: saved }} onPress={handlePress} style={s.saveProduct}>
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Ionicons name={saved ? 'heart' : 'heart-outline'} size={20} color={saved ? colors.pink : colors.navy} />
    </Animated.View>
  </Pressable>;
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background
  },
  content: {
    padding: 18,
    paddingBottom: 30
  },
  customerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 18,
    minHeight: 56,
    paddingHorizontal: 2
  },
  customerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#e4f5eb'
  },
  userName: {
    flex: 1,
    minWidth: 0,
    fontSize: 17,
    fontWeight: '750',
    color: colors.navy
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  headerAction: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: '#F2F7F4'
  },
  search: {
    height: 48,
    borderWidth: 1,
    borderColor: '#E3EAE6',
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    backgroundColor: '#F8FAF9'
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    minHeight: 46,
    color: colors.navy
  },
  banner: {
    marginTop: 20,
    borderRadius: 22,
    overflow: 'hidden',
    minHeight: 190,
    backgroundColor: '#183f30'
  },
  bannerImage: {
    borderRadius: 22
  },
  bannerOverlay: {
    flex: 1
  },
  bannerCopy: {
    paddingHorizontal: 22,
    paddingVertical: 18,
    alignItems: 'flex-start'
  },
  bannerEyebrow: {
    color: 'white',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 8
  },
  bannerTitle: {
    color: 'white',
    fontSize: 26,
    fontWeight: '800',
    lineHeight: 30
  },
  bannerSub: {
    color: '#f2f6f3',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 7
  },
  bannerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'white',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
    minHeight: 40,
    justifyContent: 'center',
    marginTop: 12
  },
  bannerButtonPressed: {
    backgroundColor: '#e4f5eb'
  },
  bannerButtonText: {
    color: '#16824e',
    fontSize: 12,
    fontWeight: '800'
  },
  categories: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    marginTop: 16,
    marginBottom: 28
  },
  category: {
    alignItems: 'center',
    width: '16.666%',
    maxWidth: '16.666%',
    flexGrow: 0,
    flexShrink: 1,
    minWidth: 0,
    gap: 7
  },
  categoryIcon: {
    width: '90%',
    maxWidth: 48,
    aspectRatio: 1,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center'
  },
  activeCategory: {
    borderWidth: 2,
    borderColor: '#ffffff'
  },
  categoryText: {
    width: '100%',
    textAlign: 'center',
    fontSize: 10,
    color: colors.muted
  },
  section: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#171717'
  },
  sectionSubtitle: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 4
  },
  seeAll: {
    fontSize: 14,
    color: colors.navy,
    fontWeight: '600'
  },
  productDetails: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10
  },
  sellerName: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 5
  },
  discountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 5
  },
  originalPrice: {
    color: colors.muted,
    fontSize: 12,
    textDecorationLine: 'line-through'
  },
  discountBadge: {
    color: '#16824e',
    backgroundColor: '#edf8f1',
    fontWeight: '700',
    fontSize: 12,
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 3
  },
  saveProduct: {
    position: 'absolute',
    right: 5,
    top: 4,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center'
  },
  count: {
    fontSize: 10,
    color: colors.muted
  },
  grid: {
    gap: 12,
    paddingBottom: 2
  },
  card: {
    width: '100%',
    backgroundColor: 'white',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ededed',
    overflow: 'hidden'
  },
  productImageWrap: {
    width: '100%',
    aspectRatio: 2.7,
    backgroundColor: '#ffffff',
    overflow: 'hidden'
  },
  productImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover'
  },
  live: {
    position: 'absolute',
    top: 7,
    left: 6,
    backgroundColor: 'white',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 3,
    backgroundColor: colors.pink
  },
  liveText: {
    fontSize: 7,
    color: colors.pink,
    fontWeight: '800'
  },
  productName: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 0
  },
  price: {
    color: colors.navy,
    fontSize: 21,
    fontWeight: '800',
    marginTop: 7
  },
  bid: {
    fontSize: 12,
    color: colors.muted,
    marginHorizontal: 14,
    marginTop: 4
  },
  nav: {
    flexDirection: 'row',
    backgroundColor: 'white',
    borderTopWidth: 1,
    borderTopColor: '#f0f1f3',
    paddingTop: 8,
    paddingBottom: 6
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3
  },
  navSelected: { backgroundColor: '#f3faf5', borderRadius: 8 },
  navText: {
    fontSize: 9,
    color: '#a1a6b0'
  },
  empty: {
    textAlign: 'center',
    color: colors.muted,
    fontSize: 13,
    lineHeight: 21,
    marginVertical: 22
  },
  savedPanel: {
    paddingTop: 24,
    gap: 18
  },
  panel: {
    paddingTop: 80,
    alignItems: 'center',
    gap: 20
  },
  overlay: {
    flex: 1,
    backgroundColor: '#126B463d',
    justifyContent: 'flex-end'
  },
  sheet: {
    backgroundColor: 'white',
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    padding: 24,
    paddingBottom: 40,
    gap: 12
  },
  detailImage: {
    height: 220,
    width: '100%',
    borderRadius: 12
  }
});
