import {cloudRequest} from '../api/cloud';
import {Inbox} from '../components/PlatformPanels';
import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, Modal, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getNotifications, Notice } from '../api/account';
import { BottomNav, ui, ProductLoadState } from '../components/Commerce';
import { GradientButton } from '../components/GradientButton';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
export function NotificationsScreen() {
  const {
    navigate,
    readNotices,
    markNoticeRead,
    openProduct,
    setProfileSection
  } = useAppStore();
  const cache = useQueryClient();
  const email = useAppStore(s => s.email);
  const [message, setMessage] = useState(false);
  const [conversation,setConversation]=useState('');
  const [offset,setOffset]=useState(0);
  const query = useQuery({
    queryKey: ['notifications',email,offset],
    queryFn: ()=>getNotifications(offset),staleTime:0,refetchInterval:2000
  });
  function open(notice: Notice) {
    cloudRequest(`/me/notifications/${notice.id}/read`,{}).then(()=>{markNoticeRead(notice.id);void cache.invalidateQueries({queryKey:['notifications']});}).catch(()=>query.refetch());
    if(notice.target?.auction_id)useAppStore.setState({selectedAuctionId:notice.target.auction_id});
    if (notice.action === 'auction') navigate('auction');else if (notice.action === 'product') openProduct('3');else if (notice.action === 'orders') {
      setProfileSection('My Orders');
      navigate('profile');
    } else {setConversation(notice.target?.conversation_id||'');setMessage(true);}
  }
  return <SafeAreaView style={ui.root}><View style={s.header}><Ionicons name="gift-outline" size={24} color="#25A86A" /><Text style={s.heading}>Notifications</Text><Pressable accessibilityRole="button" accessibilityLabel="Back to profile" onPress={() => navigate('profile')}><Ionicons name="close" size={20} color={colors.muted} /></Pressable></View><ScrollView contentContainerStyle={s.content}><ProductLoadState pending={query.isPending} error={query.isError} retry={() => query.refetch()} />{query.data?.length===0&&<Text style={ui.empty}>No notifications yet.</Text>}{query.data?.map(notice => <Pressable key={notice.id} accessibilityRole="button" accessibilityLabel={`${notice.title}, ${notice.detail}, ${notice.time}${(notice.read||readNotices.includes(notice.id)) ? ', read' : ', unread'}`} onPress={() => open(notice)} style={s.notice}><View style={[s.icon, {
          backgroundColor: notice.color
        }]}><Ionicons name={notice.icon} size={25} color="white" /></View><View style={{
          flex: 1
        }}><Text style={[s.title, (notice.read||readNotices.includes(notice.id)) && {
            fontWeight: '500'
          }]}>{notice.title}</Text><Text style={s.detail}>{notice.detail}</Text><Text style={s.time}>{notice.time}</Text></View>{!(notice.read||readNotices.includes(notice.id)) && <View style={s.unread} />}</Pressable>)}<Pressable disabled={!offset} onPress={()=>setOffset(Math.max(0,offset-24))}><Text style={ui.muted}>Previous notifications</Text></Pressable><Pressable disabled={(query.data?.length??0)<24} onPress={()=>setOffset(offset+24)}><Text style={ui.muted}>Older notifications</Text></Pressable></ScrollView><BottomNav compact="notifications" /><Modal visible={message} transparent animationType="fade" onRequestClose={() => setMessage(false)}><View style={s.overlay}><View style={s.sheet}><Text style={ui.title}>Messages</Text><ScrollView><Inbox key={conversation} conversationId={conversation}/></ScrollView></View></View></Modal></SafeAreaView>;
}
const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 22,
    paddingVertical: 20
  },
  heading: {
    flex: 1,
    fontSize: 19,
    fontWeight: '800',
    color: colors.navy
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 20
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 17
  },
  icon: {
    width: 54,
    height: 54,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111111',
    lineHeight: 19
  },
  detail: {
    fontSize: 12,
    color: '#111111',
    marginTop: 3
  },
  time: {
    fontSize: 11,
    color: '#111111',
    marginTop: 6
  },
  unread: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#126B463d'
  },
  overlay: {
    flex: 1,
    backgroundColor: '#126B463d',
    justifyContent: 'center',
    padding: 24
  },
  sheet: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 24
  },
  close: {
    textAlign: 'center',
    fontSize: 13,
    color: colors.muted,
    paddingTop: 20
  }
});
