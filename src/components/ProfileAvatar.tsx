import { getCachedProfilePhoto, cacheProfilePhoto, forgetProfilePhoto } from '../api/profilePhotoCache';
import { useAppStore } from '../store/useAppStore';
import React, { useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';

type Props = { uri?: string; name: string; size?: number };
export function ProfileAvatar(props: Props) {
 const account = useAppStore(state => state.email);
 return <AccountAvatar key={JSON.stringify([account, props.uri])} {...props} account={account} />;
}

export function AccountAvatar({ account, uri = '', name, size = 48 }: Props & { account: string }) {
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
 return <View style={[s.frame, {width:size,height:size,borderRadius:size/2}]}>
   <Text accessibilityLabel={`${name || 'Account'} profile`} style={[s.initials,{fontSize:Math.round(size*0.34)}]}>{initials}</Text>
   {!!source && <Image source={{uri: source}} accessibilityLabel={`${name || 'Account'} profile photo`} resizeMode="cover" fadeDuration={0} onError={() => {
     if (source !== uri) { forgetProfilePhoto(account, uri); setSource(uri); }
     else setSource('');
   }} style={s.image}/>}
 </View>;
}
const s=StyleSheet.create({
 frame:{flexShrink:0,overflow:'hidden',backgroundColor:'#e4f5eb',borderWidth:1,borderColor:'#c8ded1',alignItems:'center',justifyContent:'center'},
 image:{position:'absolute',width:'100%',height:'100%'},
 initials:{color:'#126B46',fontWeight:'800',textAlign:'center'},
});
