import {cloudRequest} from '../../api/cloud';
import {Inbox} from '../../components/PlatformPanels';
import { colors } from '../../theme';
import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSellerNotifications, SellerNotice } from '../../api/seller';
import { useSellerStore } from '../../store/useSellerStore';
import { useAppStore } from '../../store/useAppStore';
import { ProductLoadState, ui } from '../../components/Commerce';
import { SellerSheet } from '../../components/SellerUI';
import { GradientButton } from '../../components/GradientButton';
export function SellerNotificationsScreen() {
  const {
    readNotices,
    showReadNotices,
    markNoticeRead
  } = useSellerStore();
  const cache = useQueryClient();
  const email = useAppStore(s => s.email);
  const navigate = useAppStore(s => s.navigate);
  const [message, setMessage] = useState(false);
  const [conversation,setConversation]=useState('');
  const [offset,setOffset]=useState(0);
  const query = useQuery({
    queryKey: ['seller-notifications',email,offset],
    queryFn: ()=>getSellerNotifications(offset),staleTime:0,refetchInterval:2000
  });
  const notices = (query.data || []).filter(n => showReadNotices || !(n.read||readNotices.includes(n.id)));
  function open(notice: SellerNotice) {
    cloudRequest(`/me/notifications/${notice.id}/read`,{}).then(()=>{markNoticeRead(notice.id);void cache.invalidateQueries({queryKey:['seller-notifications']});}).catch(()=>query.refetch());
    if (notice.action === 'message') {setConversation(notice.target?.conversation_id||'');setMessage(true);}else navigate(notice.action === 'orders' ? 'sellerOrders' : notice.action === 'products' ? 'sellerProducts' : 'sellerAuctions');
  }
  return <SafeAreaView style={ui.root}><View style={s.header}><Pressable accessibilityRole="button" accessibilityLabel="Back to seller profile" hitSlop={12} onPress={() => navigate('sellerProfile')}><Ionicons name="chevron-back" size={26} color={colors.navy} /></Pressable><Text style={s.heading}>Notifications</Text></View><ScrollView contentContainerStyle={s.content}><Pressable onPress={()=>{setConversation('');setMessage(true);}}><Text style={ui.title}>Open Messages</Text></Pressable><ProductLoadState pending={query.isPending} error={query.isError} retry={() => query.refetch()} />{notices.map(notice => <Pressable accessibilityRole="button" accessibilityLabel={`${notice.title}, ${notice.detail}, ${notice.time}, ${(notice.read||readNotices.includes(notice.id)) ? 'read' : 'unread'}`} key={notice.id} onPress={() => open(notice)} style={s.notice}><View style={[s.icon, {
          backgroundColor: notice.color
        }]}><Ionicons name={notice.icon} color="white" size={24} /></View><View style={{
          flex: 1
        }}><Text style={[s.title, (notice.read||readNotices.includes(notice.id)) && {
            fontWeight: '500'
          }]}>{notice.title}</Text><Text style={s.detail}>{notice.detail}</Text></View><Text style={s.time}>{notice.time}</Text></Pressable>)}{!query.isPending && !query.isError && notices.length === 0 && <Text style={ui.empty}>You’re all caught up.</Text>}<Pressable disabled={!offset} onPress={()=>setOffset(Math.max(0,offset-24))}><Text style={ui.muted}>Previous notifications</Text></Pressable><Pressable disabled={(query.data?.length??0)<24} onPress={()=>setOffset(offset+24)}><Text style={ui.muted}>Older notifications</Text></Pressable></ScrollView>
 <SellerSheet title="Messages" visible={message} onClose={() => setMessage(false)}><Inbox key={conversation} conversationId={conversation}/></SellerSheet>
 </SafeAreaView>;
}
const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 24,
    paddingVertical: 22
  },
  heading: {
    fontSize: 20,
    fontWeight: '800',
    color: '#111111'
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 30
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 19,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f3fa'
  },
  icon: {
    height: 47,
    width: 47,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
    lineHeight: 20
  },
  detail: {
    fontSize: 12,
    color: '#111111',
    marginTop: 3
  },
  time: {
    fontSize: 11,
    color: '#111111',
    alignSelf: 'flex-start',
    paddingTop: 4
  },
  messageLabel: {
    fontSize: 11,
    color: '#111111',
    marginBottom: 10
  },
  message: {
    fontSize: 15,
    color: '#111111',
    lineHeight: 24,
    marginBottom: 20
  },
  note: {
    fontSize: 12,
    color: '#111111',
    lineHeight: 20,
    marginBottom: 24
  }
});
