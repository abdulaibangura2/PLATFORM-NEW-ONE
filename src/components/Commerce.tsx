import { decimalMoney } from '../api/money';
import { apiUrl, cloudRequest } from '../api/cloud';
import { customerProducts, isBuyerAvailable, normalizeProduct } from '../api/products';
import React from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { getProductPage } from '../api/products';
import { useAppStore } from '../store/useAppStore';
import { useSellerStore } from '../store/useSellerStore';
import { getFreshCatalog, useCatalogStore } from '../store/useCatalogStore';
import { colors } from '../theme';
export const money = (value: number | string) => `Le ${decimalMoney(value)}`;
export function useProducts(q = '', category = 'All') {
  const queryClient = useQueryClient();
  const inventory = useSellerStore(state => state.products);
  // Subscribe to stored values; time-based cache checks run outside the snapshot selector.
  const catalogProducts = useCatalogStore(state => state.products);
  const catalogCachedAt = useCatalogStore(state => state.cachedAt);
  const cachedProducts = getFreshCatalog(catalogProducts, catalogCachedAt);
  const query = useInfiniteQuery({
    queryKey: ['products', q, category], initialPageParam: 0,
    queryFn: ({pageParam}) => getProductPage(pageParam, q, category),
    getNextPageParam: page => page.offset + page.items.length < page.total ? page.offset + page.limit : undefined,
    placeholderData: keepPreviousData, staleTime: 30_000, enabled: !!apiUrl,
    // Keep the visible catalog steady on focus/network changes. Returning to
    // this screen still refreshes stale data, and explicit invalidations still work.
    refetchOnWindowFocus: false, refetchOnReconnect: false
  });
  const matches = (product: ReturnType<typeof normalizeProduct>) =>
    isBuyerAvailable(product) &&
    (category === 'All' || product.category === category) &&
    (!q.trim() || `${product.name} ${product.description}`.toLowerCase().includes(q.trim().toLowerCase()));
  // Previous query results must never show products from the category just left.
  const knownProducts = !apiUrl ? customerProducts(inventory) : [
    ...cachedProducts,
    ...queryClient.getQueriesData<import('@tanstack/react-query').InfiniteData<import('../api/products').ProductPage>>({queryKey: ['products']})
      .flatMap(([, data]) => data?.pages.flatMap(page => page.items) ?? [])
  ];
  const immediateProducts = [...new Map(knownProducts.map(product => [product.id, product])).values()].filter(matches);
  const hasCurrentResults = query.data && !query.isPlaceholderData;
  const data = hasCurrentResults ? query.data.pages.flatMap(page => page.items) : immediateProducts;
  return {...query, data,
    isPending: !!apiUrl && !hasCurrentResults && query.isFetching,
    hasNextPage: !query.isPlaceholderData && query.hasNextPage
  };
}
export function useCart(checkout = false) {
  const email = useAppStore(s=>s.email);
  const selected=useAppStore(s=>s.checkoutProductId);
  const query = useQuery({queryKey:['cart',email],queryFn:()=>cloudRequest('/cart'),enabled:!!email,staleTime:15_000,refetchInterval:15_000,refetchIntervalInBackground:false});
  const allItems: {productId:string;quantity:number;stock:number;available:boolean;product:ReturnType<typeof normalizeProduct>&{priceExact:string}}[]=(query.data?.items ?? []).map((item:any)=>({...item,product:{...normalizeProduct(item.product),priceExact:String(item.product.amount)}}));
  const items=checkout && selected?allItems.filter(i=>i.productId===selected).map(i=>({...i,quantity:1})):allItems;
  const subtotal=checkout && selected?(items[0]?.product.priceExact ?? '0.00'):(query.data?.subtotal ?? '0.00');
  return {...query,items,count:checkout&&selected?items.length:query.data?.count ?? 0,subtotal,
    deliveryFee:0,deliveryDiscount:0,discount:0,discountPercent:0,total:subtotal,quoted:false};
}
export function Header({
  title,
  onBack,
  cart = false,
  titleSize,
  right
}: {
  title: string;
  titleSize?: number;
  onBack: () => void;
  cart?: boolean;
  right?: React.ReactNode;
}) {
  const navigate = useAppStore(s => s.navigate);
  const count = useCart().count;
  return <View style={ui.header}><Pressable accessibilityRole="button" accessibilityLabel="Go back" hitSlop={12} onPress={onBack}><Ionicons name="chevron-back" size={26} color={colors.navy} /></Pressable><Text style={[ui.headerTitle, titleSize !== undefined && { fontSize: titleSize }]}>{title}</Text>{cart ? <Pressable accessibilityRole="button" accessibilityLabel={`Open cart, ${count} items`} hitSlop={10} onPress={() => navigate('cart')}><Ionicons name="cart-outline" size={24} color={colors.navy} />{count > 0 && <View style={ui.badge}><Text style={ui.badgeText}>{count}</Text></View>}</Pressable> : right || <View style={{
      width: 26
    }} />}</View>;
}
export function ProductLoadState({
  pending,
  error,
  retry
}: {
  pending: boolean;
  error: boolean;
  retry: () => void;
}) {
  return pending ? <ActivityIndicator style={{
    margin: 40
  }} color={colors.pink} /> : error ? <Pressable accessibilityRole="button" onPress={retry}><Text style={ui.empty}>Could not load products. Tap to retry.</Text></Pressable> : null;
}
export function BottomNav({
  compact
}: {
  compact?: 'notifications' | 'profile';
} = {}) {
  const {
    tab,
    setTab,
    navigate
  } = useAppStore();
  const screen = useAppStore(s => s.screen);
  const allTabs = [{
    name: 'Home',
    icon: 'home-outline'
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
  const tabs = compact ? [{
    name: 'Home',
    icon: 'home-outline'
  }, {
    name: 'Search',
    icon: 'search-outline'
  }, {
    name: 'Cart',
    icon: 'cart-outline'
  }, {
    name: 'Profile',
    icon: 'person-outline'
  }] as const : allTabs;
  return <View style={ui.nav}>{tabs.map(t => <Pressable key={t.name} accessibilityRole="tab" accessibilityState={{
      selected: compact ? t.name === 'Profile' ? screen === 'profile' || screen === 'notifications' : t.name === 'Cart' ? screen === 'cart' : t.name === 'Home' ? screen === 'home' : screen === 'search' : tab === t.name
    }} onPress={() => t.name === 'Cart' ? navigate('cart') : setTab(t.name)} style={({ pressed }) => [ui.navItem, (compact ? t.name === 'Profile' ? screen === 'profile' || screen === 'notifications' : t.name === 'Cart' ? screen === 'cart' : t.name === 'Home' ? screen === 'home' : screen === 'search' : tab === t.name) && ui.navSelected, pressed && ui.navPressed]}><Ionicons name={t.icon} size={21} color={compact === 'profile' ? '#000000' : (compact ? t.name === 'Profile' ? screen === 'profile' || screen === 'notifications' : t.name === 'Cart' ? screen === 'cart' : t.name === 'Home' ? screen === 'home' : screen === 'search' : tab === t.name) ? colors.pink : '#aeb3bd'} /><Text style={[ui.navText, (compact ? t.name === 'Profile' ? screen === 'profile' || screen === 'notifications' : t.name === 'Cart' ? screen === 'cart' : t.name === 'Home' ? screen === 'home' : screen === 'search' : tab === t.name) && {
        color: colors.pink,
        fontWeight: '700'
      }]}>{t.name}</Text></Pressable>)}</View>;
}
export const ui = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background
  },
  content: {
    padding: 20,
    paddingBottom: 25
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    height: 57
  },
  headerTitle: {
    flex: 1,
    fontSize: 19,
    fontWeight: '800',
    color: colors.navy
  },
  badge: {
    position: 'absolute',
    right: -6,
    top: -6,
    backgroundColor: colors.pink,
    borderRadius: 9,
    minWidth: 16,
    alignItems: 'center'
  },
  badgeText: {
    fontSize: 9,
    color: 'white',
    fontWeight: '700'
  },
  title: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 15
  },
  muted: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 19
  },
  empty: {
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
    padding: 30,
    lineHeight: 22
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  footer: {
    padding: 20,
    paddingBottom: 18,
    borderTopWidth: 1,
    borderTopColor: '#edf0f8',
    backgroundColor: 'white'
  },
  nav: {
    flexDirection: 'row',
    backgroundColor: 'white',
    borderTopWidth: 1,
    borderTopColor: '#f0f1f3',
    paddingTop: 9,
    paddingBottom: 7
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    borderRadius: 8,
    paddingVertical: 2
  },
  navPressed: { backgroundColor: '#e8f5ed' },
  navSelected: { backgroundColor: '#f3faf5' },
  navText: {
    fontSize: 9,
    color: '#a1a6b0'
  }
});
