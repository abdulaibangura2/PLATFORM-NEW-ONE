import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppStore } from '../store/useAppStore';
import { GradientButton } from '../components/GradientButton';

export function GetStartedScreen() {
  const navigate = useAppStore(state => state.navigate);
  return <LinearGradient colors={['#16824E', '#0B4F35', '#08442E']} style={s.root}><SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
      <View style={s.brandRow}><View style={s.brandMark}><MaterialCommunityIcons name="shopping-outline" size={18} color="#0B4F35" /></View><Text style={s.brand}>ONLINE AUCTION</Text></View>
      <View style={s.intro}>
        <View style={s.illustration} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={s.halo} /><View style={s.iconCard}><MaterialCommunityIcons name="cart-outline" size={74} color="#16824E" /></View>
        </View>
        <Text accessibilityRole="header" style={s.eyebrow}>SHOP WITH CONFIDENCE</Text>
        <Text accessibilityRole="header" style={s.title}>{'Your next great find\nstarts here.'}</Text>
        <Text style={s.subtitle}>Discover great deals and place your next purchase.</Text>
      </View>
      <View style={s.actions}>
        <GradientButton title="Get Started" square onPress={() => navigate('buyer')} />
        <GradientButton title="Login" square onPress={() => navigate('login')} />
      </View>
    </ScrollView>
  </SafeAreaView></LinearGradient>;
}

const s = StyleSheet.create({
  root: {flex:1},
  safe: {flex:1},
  content: {flexGrow:1, justifyContent:'space-between', paddingHorizontal:24, paddingTop:28, paddingBottom:26},
  brandRow: {flexDirection:'row', alignItems:'center', alignSelf:'center', gap:9},
  brandMark: {width:34, height:34, borderRadius:17, backgroundColor:'#ffffff', alignItems:'center', justifyContent:'center'},
  brand: {fontSize:13, letterSpacing:2, fontWeight:'800', color:'#ffffff'},
  intro: {alignItems:'center', marginTop:24},
  illustration: {height:190, width:260, flexDirection:'row', alignItems:'center', justifyContent:'center', marginBottom:24},
  halo: {position:'absolute', width:220, height:170, borderRadius:110, backgroundColor:'rgba(255,255,255,0.12)'},
  iconCard: {width:138, height:138, borderRadius:38, backgroundColor:'#ffffff', alignItems:'center', justifyContent:'center', transform:[{rotate:'-5deg'}], shadowColor:'#063d29', shadowOpacity:0.22, shadowRadius:18, shadowOffset:{width:0,height:10}, elevation:8},
  eyebrow: {fontSize:11, letterSpacing:2.2, fontWeight:'800', color:'#BEE9D0', textAlign:'center'},
  title: {fontSize:34, lineHeight:39, fontWeight:'900', color:'#ffffff', textAlign:'center', marginTop:12},
  subtitle: {fontSize:16, lineHeight:24, color:'#E4F5EB', textAlign:'center', marginTop:16, maxWidth:320},
  actions: {gap:12, marginTop:30, width:'100%', backgroundColor:'#ffffff', padding:18, borderRadius:22, shadowColor:'#063d29', shadowOpacity:0.16, shadowRadius:18, shadowOffset:{width:0,height:8}, elevation:6},
});
