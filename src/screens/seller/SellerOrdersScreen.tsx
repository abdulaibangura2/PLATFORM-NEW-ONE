import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OrderHistory } from '../../components/OrderHistory';
import { Header } from '../../components/Commerce';
import { SellerBottomNav } from '../../components/SellerNavigation';
import { useAppStore } from '../../store/useAppStore';
export function SellerOrdersScreen() {
 const navigate=useAppStore(s=>s.navigate);
 return <SafeAreaView style={s.root}><Header title="Orders" onBack={()=>navigate('sellerDashboard')}/><ScrollView contentContainerStyle={s.content}><View style={s.intro}><Text style={s.eyebrow}>ORDER MANAGEMENT</Text><Text style={s.title}>Every order, in one place</Text><Text style={s.subtitle}>Review purchases, payment status and customer details.</Text></View><OrderHistory role="seller"/></ScrollView><SellerBottomNav/></SafeAreaView>;
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:'#F6F8F5'},content:{width:'100%',maxWidth:760,alignSelf:'center',paddingHorizontal:20,paddingBottom:28},intro:{paddingVertical:20,gap:8},eyebrow:{color:'#54755C',fontSize:10,fontWeight:'700',letterSpacing:1.4},title:{color:'#20392C',fontSize:24,fontWeight:'700'},subtitle:{color:'#718177',fontSize:13,lineHeight:20}});
