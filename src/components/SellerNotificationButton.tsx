import React from 'react';
import { Pressable, Text, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { apiUrl } from '../api/cloud';
import { getSellerUnreadCount } from '../api/sellerNotificationCount';
import { useAppStore } from '../store/useAppStore';

export function SellerNotificationButton() {
  return <NotificationButton seller />;
}

export function BuyerNotificationButton() {
  return <NotificationButton seller={false} />;
}

function NotificationButton({ seller }: { seller: boolean }) {
  const email = useAppStore(s => s.email);
  const navigate = useAppStore(s => s.navigate);
  const query = useQuery({
    queryKey: [seller ? 'seller-notifications' : 'notifications', email, 'unread-count'],
    queryFn: getSellerUnreadCount,
    enabled: !!apiUrl && !!email,
    refetchInterval: 2000,
    refetchIntervalInBackground: true,
    staleTime: 0
  });
  const count = query.data?.count ?? 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Open ${seller ? 'seller' : 'buyer'} notifications (${count} unread)`}
    onPress={() => navigate(seller ? 'sellerNotifications' : 'notifications')} style={({ pressed }) => [styles.button, pressed && styles.pressedButton]}>
    <Ionicons name="notifications-outline" size={23} color="#475569" />
    {count > 0 && <Text style={styles.badge}>{count > 99 ? '99+' : count}</Text>}
  </Pressable>;
}
const styles = StyleSheet.create({
  button: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', position: 'relative',
    borderRadius: 20, backgroundColor: '#F1F5F9' },
  pressedButton: { opacity: 0.75 },
  badge: { position: 'absolute', top: 0, right: 0, minWidth: 18, height: 18, borderRadius: 9,
    paddingHorizontal: 4, backgroundColor: '#FFFFFF', color: '#B91C1C', fontSize: 10,
    fontWeight: '800', textAlign: 'center', lineHeight: 18, overflow: 'hidden' }
});
