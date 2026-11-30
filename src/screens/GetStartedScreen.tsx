import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppStore } from '../store/useAppStore';
import { GradientButton } from '../components/GradientButton';
import { colors } from '../theme';

export function GetStartedScreen() {
  const navigate = useAppStore(state => state.navigate);
  return <LinearGradient colors={['#16824E', '#0B4F35', '#08442E']} style={s.root}><SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={s.content}>
      <View style={s.intro}>
        <View style={s.illustration} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={s.halo} />
          <MaterialCommunityIcons name="cart-outline" size={106} color="#ffffff" />
        </View>
        <Text accessibilityRole="header" style={s.title}>{'Welcome to\nOnline Auction'}</Text>
        <Text style={s.subtitle}>{'Discover great deals\nand place your next bid.'}</Text>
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
  content: {flexGrow:1, justifyContent:'center', paddingHorizontal:30, paddingVertical:36},
  intro: {alignItems:'center'},
  illustration: {height:180, width:250, flexDirection:'row', alignItems:'center', justifyContent:'center', marginBottom:28},
  halo: {position:'absolute', width:190, height:150, borderRadius:95, backgroundColor:'rgba(255,255,255,0.10)'},
  title: {fontSize:28, lineHeight:34, fontWeight:'800', color:'#ffffff', textAlign:'center'},
  subtitle: {fontSize:16, lineHeight:24, color:'#ffffff', textAlign:'center', marginTop:20},
  actions: {gap:14, marginTop:42, width:'100%', backgroundColor:colors.background, padding:16, borderRadius:20},
});
