import React, { useState } from 'react';
import { Image, View, StyleSheet, type StyleProp, type ImageStyle, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

export function AuctionImage({ uri, fallbackUri, style, resizeMode = 'cover' }: { uri?: string; fallbackUri?: string; style: StyleProp<ImageStyle>; resizeMode?: 'cover' | 'contain' }) {
 const [failed, setFailed] = useState<string[]>([]);
 const source = [uri, fallbackUri].find(value => value?.trim() && !failed.includes(value));
 return source ? <Image source={{ uri: source }} style={style} resizeMode={resizeMode} onError={() => setFailed(previous => [...previous, source])} /> :
 <View accessibilityLabel="Auction image unavailable" style={[style as StyleProp<ViewStyle>, styles.placeholder]}><Ionicons name="image-outline" size={28} color="#7B9281" /></View>;
}
const styles = StyleSheet.create({placeholder:{alignItems:'center',justifyContent:'center',backgroundColor:'#EDF3ED'}});
