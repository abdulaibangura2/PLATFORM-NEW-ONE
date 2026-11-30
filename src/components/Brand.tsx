import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { colors } from '../theme';
export function Brand({
  compact = false, showIcon = true
}: {
  compact?: boolean; showIcon?: boolean;
}) {
  return <View style={[s.brand, compact && s.compact]}>{showIcon && <LinearGradient colors={['#25A86A', '#25A86A']} style={[s.mark, compact && s.smallMark]}><MaterialCommunityIcons name="gavel" color="white" size={compact ? 23 : 46} /></LinearGradient>}<View><Text style={[s.title, compact && s.smallTitle]}>ONLINE AUCTION</Text><Text style={[s.platform, compact && s.smallTitle]}>PLATFORM</Text><Text style={[s.tagline, compact && s.smallTagline]}>Buy · Sell · Bid · Grow</Text></View></View>;
}
const s = StyleSheet.create({
  brand: {
    alignItems: 'center',
    gap: 12
  },
  compact: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 7
  },
  mark: {
    width: 78,
    height: 78,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center'
  },
  smallMark: {
    width: 43,
    height: 43
  },
  title: {
    color: '#000000',
    fontSize: 24,
    fontWeight: '400',
    textAlign: 'center'
  },
  platform: {
    color: '#000000',
    fontSize: 24,
    fontWeight: '400',
    textAlign: 'center'
  },
  tagline: {
    color: colors.navy,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 5,
    letterSpacing: 1
  },
  smallTitle: {
    fontSize: 13,
    lineHeight: 14
  },
  smallTagline: {
    fontSize: 7,
    marginTop: 2,
    letterSpacing: 0.4
  }
});
