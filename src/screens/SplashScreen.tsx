import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, Easing } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

export function SplashScreen({ onContinue }: { onContinue: () => void }) {
  const arrowOffset = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const motion = Animated.loop(Animated.sequence([
      Animated.timing(arrowOffset, { toValue: 4, duration: 420, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(arrowOffset, { toValue: 0, duration: 420, easing: Easing.inOut(Easing.ease), useNativeDriver: true })
    ]));
    motion.start();
    return () => motion.stop();
  }, [arrowOffset]);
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
    <View style={s.footer}>
      <Pressable accessibilityRole="button" accessibilityLabel="Continue to Online Auction Platform" onPress={onContinue} style={({ pressed }) => [s.continueButton, pressed && s.continuePressed]}>
        <Text style={s.continueText}>Continue</Text>
        <Animated.View style={{ transform: [{ translateX: arrowOffset }] }}><MaterialCommunityIcons name="arrow-right" size={21} color="#16824E" /></Animated.View>
      </Pressable>
    </View>
  </View>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff' },
  green: { height: '82%', borderBottomLeftRadius: 180, borderBottomRightRadius: 180, overflow: 'hidden' },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  brand: { alignItems: 'center', gap: 18 },
  title: { color: '#ffffff', fontSize: 38, lineHeight: 41, fontWeight: '900', textAlign: 'center' },
  tagline: { color: '#ffffff', fontSize: 15, fontWeight: '600', letterSpacing: 0.5 },
  footer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 8 },
  continueButton: { minHeight: 48, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  continuePressed: { opacity: 0.65 },
  continueText: { color: '#16824E', fontSize: 16, fontWeight: '800', letterSpacing: 0.2 },
});
