import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

export function SplashScreen() {
  return <View style={s.root} accessibilityLabel="Online Auction Platform splash screen">
    <LinearGradient colors={['#16824E', '#0B4F35', '#08442E']} style={s.green}>
      <SafeAreaView style={s.content}>
        <View accessible accessibilityLabel="Online Auction Platform. Buy, Sell, Bid, Win." style={s.brand}>
          <MaterialCommunityIcons name="cart-outline" size={106} color="#ffffff" />
          <Text style={s.title}>{'Online\nAuction\nPlatform'}</Text>
          <Text style={s.tagline}>Buy · Sell · Bid · Win</Text>
        </View>
      </SafeAreaView>
    </LinearGradient>
  </View>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff' },
  green: { height: '86%', borderBottomLeftRadius: 220, borderBottomRightRadius: 220, overflow: 'hidden' },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  brand: { alignItems: 'center', gap: 18 },
  title: { color: '#ffffff', fontSize: 38, lineHeight: 41, fontWeight: '900', textAlign: 'center' },
  tagline: { color: '#ffffff', fontSize: 15, fontWeight: '600', letterSpacing: 0.5 },
});
