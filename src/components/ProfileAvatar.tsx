import { getCachedProfilePhoto, cacheProfilePhoto, forgetProfilePhoto } from '../api/profilePhotoCache';
import { useAppStore } from '../store/useAppStore';
import React, { useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet, Modal, Pressable } from 'react-native';

type Props = { uri?: string; name: string; size?: number; previewOnPress?: boolean };
export function ProfileAvatar(props: Props) {
 const account = useAppStore(state => state.email);
 return <AccountAvatar key={JSON.stringify([account, props.uri])} {...props} account={account} />;
}

export function AccountAvatar({ account, uri = '', name, size = 48, previewOnPress = true }: Props & { account: string }) {
 const [previewVisible, setPreviewVisible] = useState(false);
 const [source, setSource] = useState(() => {
   const cached = getCachedProfilePhoto(account, uri);
   // A remote photo is downloaded only by the cache, then rendered locally.
   return cached !== uri || !/^https?:\/\//.test(uri) ? cached : '';
 });
 useEffect(() => {
   let active = true;
   if (uri) void cacheProfilePhoto(account, uri).then(value => {
     if (active) setSource(value);
   }).catch(() => { if (active) setSource(uri); });
   return () => { active = false; };
 }, [account, uri]);
 const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'S';
 const avatar = <View style={[s.frame, {width:size,height:size,borderRadius:size/2}]}>
   <Text accessibilityLabel={`${name || 'Account'} profile`} style={[s.initials,{fontSize:Math.round(size*0.34)}]}>{initials}</Text>
   {!!source && <Image source={{uri: source}} accessibilityLabel={`${name || 'Account'} profile photo`} resizeMode="cover" fadeDuration={0} onError={() => {
     if (source !== uri) { forgetProfilePhoto(account, uri); setSource(uri); }
     else setSource('');
   }} style={s.image}/>}
 </View>;
 return <>
   {previewOnPress ? <Pressable accessibilityRole="button" accessibilityLabel={`Preview ${name || 'account'} profile photo`} onPress={event => { event.stopPropagation(); setPreviewVisible(true); }}>{avatar}</Pressable> : avatar}
   <Modal visible={previewVisible} transparent animationType="fade" onRequestClose={() => setPreviewVisible(false)}>
     <Pressable accessibilityRole="button" accessibilityLabel="Close profile photo preview" style={s.previewOverlay} onPress={() => setPreviewVisible(false)}>
       <Pressable onPress={event => event.stopPropagation()} style={s.previewCard}>
         {source ? <Image source={{ uri: source }} accessibilityLabel={`${name || 'Account'} profile photo preview`} resizeMode="contain" style={s.previewImage} /> : <Text style={s.previewInitials}>{initials}</Text>}
         <Text style={s.previewName}>{name || 'Account'}</Text>
       </Pressable>
     </Pressable>
   </Modal>
 </>;
}
const s=StyleSheet.create({
 frame:{flexShrink:0,overflow:'hidden',backgroundColor:'#e4f5eb',borderWidth:1,borderColor:'#c8ded1',alignItems:'center',justifyContent:'center'},
 image:{position:'absolute',width:'100%',height:'100%'},
 initials:{color:'#126B46',fontWeight:'800',textAlign:'center'},
 previewOverlay:{flex:1,backgroundColor:'rgba(0,0,0,0.78)',alignItems:'center',justifyContent:'center',padding:24},
 previewCard:{width:'100%',maxWidth:420,alignItems:'center',gap:16},
 previewImage:{width:'100%',height:360,borderRadius:18,backgroundColor:'#ffffff'},
 previewInitials:{width:220,height:220,borderRadius:110,backgroundColor:'#e4f5eb',color:'#126B46',fontSize:72,fontWeight:'800',textAlign:'center',textAlignVertical:'center'},
 previewName:{color:'#ffffff',fontSize:18,fontWeight:'700'},
});
