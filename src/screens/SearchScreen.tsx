import { CartProductImage } from '../components/CartProductImage';
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, Image, ScrollView, StyleSheet, Keyboard } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
import { Header, BottomNav, ProductLoadState, ui, useProducts } from '../components/Commerce';
const categories = [{
  name: 'Electronics',
  icon: 'tv-outline',
  iconColor: '#15825a',
  color: '#111111'
}, {
  name: 'Fashion',
  icon: 'shirt-outline',
  iconColor: '#a14ba0',
  color: '#111111'
}, {
  name: 'Jewelry',
  icon: 'diamond-outline',
  iconColor: '#179c84',
  color: '#111111'
}, {
  name: 'Watches',
  icon: 'watch-outline',
  iconColor: '#287db4',
  color: '#111111'
}, {
  name: 'Furniture',
  icon: 'bed-outline',
  iconColor: '#d99120',
  color: '#111111'
}] as const;
export function SearchScreen() {
  const {
    category,
    setCategory,
    openProduct,
    navigate
  } = useAppStore();
  const [search, setSearch] = useState('');
  const query = useProducts(search, category);
  const products = query.data || [];
  return <SafeAreaView style={ui.root}><Header title="Search" onBack={() => {
    Keyboard.dismiss();
    navigate('home');
  }} /><ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
    <View style={s.search}><Ionicons name="search" size={19} color={colors.navy} /><TextInput autoCapitalize="none" accessibilityLabel="Search products" placeholder="Search products..." placeholderTextColor={colors.muted} value={search} onChangeText={setSearch} style={s.input} /><Pressable accessibilityRole="button" accessibilityLabel="Open cart" onPress={() => navigate('cart')}><Ionicons name="cart-outline" size={22} color={colors.navy} /></Pressable></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.quick} contentContainerStyle={s.quickContent}>{[{ name: 'All', icon: 'grid-outline', iconColor: '#4f759d' } as const, ...categories].map(item => <Pressable key={item.name} accessibilityRole="button" accessibilityState={{
          selected: category === item.name
        }} onPress={() => setCategory(item.name)} style={s.quickItem}><View style={[s.quickIcon, {
            backgroundColor: '#ffffff',
            borderColor: category === item.name ? item.iconColor : '#edf0f8'
          }]}><Ionicons name={item.icon} size={24} color={item.iconColor} /></View><Text style={[s.quickLabel, category === item.name && { color: item.iconColor, fontWeight: '700' }]}>{item.name}</Text></Pressable>)}</ScrollView>
    <View style={ui.row}><Text style={ui.title}>{search || category !== 'All' ? 'Search Results' : 'Trending Searches'}</Text>{category !== 'All' && <Pressable onPress={() => setCategory('All')} accessibilityRole="button"><Text style={s.reset}>Clear filter</Text></Pressable>}</View>
    <ProductLoadState pending={query.isPending && products.length === 0} error={query.isError && products.length === 0} retry={() => query.refetch()} />
    <View style={s.grid}>{products.map(p => <Pressable accessibilityRole="button" accessibilityLabel={`View ${p.name}`} key={p.id} onPress={() => openProduct(p.id, 'search')} style={s.card}><CartProductImage uri={p.image} style={s.image} /><Text style={s.productName}>{p.name}</Text><Text style={s.price}>{p.price}</Text>{p.originalPrice != null && p.originalPrice > p.amount && <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Text style={{ textDecorationLine: 'line-through', color: colors.muted }}>NLE {p.originalPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text><Text style={{ color: '#16824e', fontWeight: '700' }}>{p.discountPercent ?? Math.round((1-p.amount/p.originalPrice)*100)}% off</Text></View>}</Pressable>)}</View>
    {query.hasNextPage && <Pressable disabled={query.isFetchingNextPage} onPress={() => query.fetchNextPage()}><Text style={ui.empty}>{query.isFetchingNextPage ? 'Loading...' : 'Load more products'}</Text></Pressable>}
    {!query.isPending && !query.isError && products.length === 0 && <Text style={ui.empty}>No products in this category yet.</Text>}
    <Text style={[ui.title, {
        marginTop: 25
      }]}>Browse Categories</Text>
    {categories.map(c => <Pressable accessibilityRole="button" accessibilityState={{
        selected: category === c.name
      }} key={c.name} onPress={() => setCategory(c.name)} style={[s.category, category === c.name && {
        backgroundColor: '#f4edff'
      }]}><Ionicons name={c.icon} size={21} color={c.color} /><Text style={s.categoryName}>{c.name}</Text><Ionicons name="chevron-forward" size={17} color="#61C78E" /></Pressable>)}
  </ScrollView><BottomNav /></SafeAreaView>;
}
const s = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'white',
    borderRadius: 9,
    paddingHorizontal: 12,
    height: 43
  },
  input: {
    flex: 1,
    color: colors.navy,
    fontSize: 17,
    minHeight: 50
  },
  quick: {
    marginTop: 22,
    marginBottom: 25
  },
  quickContent: {
    flexDirection: 'row',
    flexGrow: 1,
    justifyContent: 'space-between',
    gap: 12
  },
  quickItem: {
    minWidth: 60,
    alignItems: 'center',
    gap: 7
  },
  quickIcon: {
    borderWidth: 1,
    width: 45,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  quickLabel: {
    fontSize: 11,
    color: colors.muted
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12
  },
  card: {
    width: '47%',
    flexGrow: 1,
    maxWidth: '49%',
    backgroundColor: 'white',
    borderRadius: 9,
    padding: 8,
    borderWidth: 1,
    borderColor: '#edf0f8'
  },
  image: {
    width: '100%',
    height: 111,
    borderRadius: 5
  },
  productName: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 9
  },
  price: {
    fontSize: 11,
    color: colors.navy,
    fontWeight: '600',
    marginTop: 5,
    marginBottom: 6
  },
  category: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 10,
    paddingHorizontal: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f1f8',
    borderRadius: 5
  },
  categoryName: {
    flex: 1,
    color: '#111111',
    fontSize: 13
  },
  reset: {
    color: colors.pink,
    fontSize: 11,
    marginBottom: 15
  }
});
