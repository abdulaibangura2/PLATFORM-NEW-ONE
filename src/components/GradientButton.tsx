import React from 'react';
import { Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
export function GradientButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  dimWhenDisabled = true,
  warm = false,
  square = false,
  compact = false,
  checkout = false,
  short = false
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  dimWhenDisabled?: boolean;
  warm?: boolean;
  square?: boolean;
  compact?: boolean;
  checkout?: boolean;
  short?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{disabled: disabled || loading, busy: loading}} onPress={onPress} disabled={disabled || loading} style={({
    pressed
  }) => ({
    opacity: disabled && dimWhenDisabled ? 0.5 : pressed ? 0.9 : 1,
    ...(checkout ? { width: '100%' as const } : {}),
    transform: [{ scale: pressed ? 0.985 : 1 }]
  })}><LinearGradient colors={warm ? ['#16824E', '#0B4F35', '#08442E'] : ['#16824E', '#0B4F35', '#08442E']} start={{
      x: 0,
      y: 0
    }} end={{
      x: 1,
      y: 1
    }} style={[s.button, compact && s.compactButton, short && s.shortButton, square && {
      borderRadius: 12
    }, checkout && s.checkoutButton]}>{loading ? <ActivityIndicator color="white" /> : <Text style={[s.text, checkout && s.checkoutText]}>{title}</Text>}</LinearGradient></Pressable>;
}
const s = StyleSheet.create({
  button: {
    height: 51,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center'
  },
  compactButton: { height: 46, minWidth: 196, paddingHorizontal: 26, alignSelf: 'center' },
  checkoutButton: { width: '100%', height: 50, borderRadius: 28, paddingHorizontal: 18 },
  checkoutText: { fontSize: 16 },
  shortButton: { width: '70%', alignSelf: 'center', paddingHorizontal: 12 },
  text: {
    color: 'white',
    fontWeight: '800',
    fontSize: 17,
    textAlign: 'center',
    includeFontPadding: false,
    flexShrink: 1
  }
});
