import { OrderHistory } from '../../components/OrderHistory';
import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { Header, ui, money, ProductLoadState } from '../../components/Commerce';
import { SellerSheet } from '../../components/SellerUI';
import { GradientButton } from '../../components/GradientButton';
import { useAppStore } from '../../store/useAppStore';
import { getSellerOrders, SellerOrder, OrderStatus } from '../../api/seller';
const badges: Record<OrderStatus, {
  backgroundColor: string;
  color: string;
}> = {
  Cancelled: {backgroundColor:'#edf0f7',color:'#111111'},
  Pending: {
    backgroundColor: '#E4F5EB',
    color: '#111111'
  },
  Processing: {
    backgroundColor: '#E4F5EB',
    color: '#111111'
  },
  Shipped: {
    backgroundColor: '#E4F5EB',
    color: '#111111'
  },
  Delivered: {
    backgroundColor: '#edebff',
    color: '#111111'
  }
};
export function SellerOrdersScreen() {
 const navigate=useAppStore(s=>s.navigate);
 return <SafeAreaView style={ui.root}><Header title="Orders" onBack={()=>navigate('sellerDashboard')} /><ScrollView contentContainerStyle={s.content}><OrderHistory role="seller" /></ScrollView></SafeAreaView>;
}

const s = StyleSheet.create({
  filters: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 22,
    marginTop: 6,
    marginBottom: 10
  },
  filter: {
    flex: 1,
    backgroundColor: '#edf1ff',
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: 'center'
  },
  activeFilter: {
    backgroundColor: '#16824e'
  },
  filterLabel: {
    fontSize: 10,
    color: '#111111',
    fontWeight: '700'
  },
  content: {
    paddingHorizontal: 23,
    paddingBottom: 24
  },
  order: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#edf0f8',
    paddingVertical: 23
  },
  orderId: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111111'
  },
  product: {
    fontSize: 14,
    color: '#111111',
    marginTop: 5
  },
  price: {
    fontSize: 13,
    color: '#111111',
    marginTop: 5
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8
  },
  badgeLabel: {
    fontSize: 11,
    fontWeight: '700'
  },
  detailTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111111',
    marginBottom: 20
  },
  note: {
    fontSize: 13,
    lineHeight: 21,
    color: '#111111',
    marginBottom: 13
  }
});
