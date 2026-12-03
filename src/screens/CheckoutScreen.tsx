import { cartSellerTotals } from '../components/cartSellerTotals';
import { CartSummary } from '../components/CartSummary';
import React, { useState, useRef, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cloudRequest } from '../api/cloud';
import { submissionKey } from '../api/commerce';
import { View, Text, Pressable, ScrollView, TextInput, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Controller, useForm } from 'react-hook-form';
import { useCart } from '../components/Commerce';
import { useAppStore } from '../store/useAppStore';
type Delivery = {
  name: string;
  address: string;
  phone: string;
  area: string;
};
const methods = [
  {id:'mobile',label:'Mobile Money',icon:'phone-portrait-outline',color:'#7C3AED'},
  {id:'card',label:'Card',icon:'card-outline',color:'#2563EB'},
  {id:'cash',label:'Cash on Delivery',icon:'cash-outline',color:'#16824E'}
] as const;
export function CheckoutScreen() {
  const {
    navigate,
    setDelivery,
    paymentMethod: method,
    setPaymentMethod
  } = useAppStore();
  const selection=useAppStore(s=>s.checkoutProductId);
  const email=useAppStore(s=>s.email);
  const cart = useCart(true);
  const cache=useQueryClient();
  const [quote,setQuote]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [editingAddress,setEditingAddress]=useState(true);
  const [focusedDeliveryField,setFocusedDeliveryField]=useState<keyof Delivery | null>(null);
  const key=useRef(submissionKey());
  const submitting=useRef(false);
  const {
    control,
    handleSubmit, watch, reset, getValues,
  } = useForm<Delivery>({
    defaultValues: cache.getQueryData<{address:Delivery}>(['checkout-payment',email])?.address ?? {name:'', address:'', area:'', phone:''}
  });
  const addresses=useQuery({queryKey:['addresses'],queryFn:()=>cloudRequest('/me/addresses')});
  useEffect(()=>{const subscription=watch(()=>{setQuote(null);setError('');});return()=>subscription.unsubscribe();},[watch]);
  async function submit(values: Delivery) {
    if (submitting.current || busy || cart.isPending || cart.isError || !cart.items.length) return;
    submitting.current=true;setBusy(true);setError('');
    try {
      const result=await cloudRequest('/delivery/quote',{...values,...(selection?{product_id:selection}:{})});
      key.current=submissionKey();setQuote(result);setDelivery(values);
      cache.setQueryData(['checkout-payment',email],{quote:result,address:values,selection,idempotencyKey:key.current});
      navigate('payment');
    } catch(e){setError(e instanceof Error?e.message:'Could not complete the request.');if(e && typeof e==='object' && 'status' in e && (e.status===409||e.status===503))setQuote(null);}
    finally{submitting.current=false;setBusy(false);}
  }
  const values=getValues();
  const buttonTitle='Proceed to Payment';
  function chooseAddress(address: Delivery) {
    reset({name:address.name,address:address.address,area:address.area,phone:address.phone});
    setQuote(null);setError('');setEditingAddress(false);
    setDelivery(address);
  }
  return <SafeAreaView style={s.root}>
    <View style={s.header}><Pressable style={s.backButton} accessibilityRole="button" accessibilityLabel="Go back" disabled={busy} hitSlop={12} onPress={()=>navigate(selection?'details':'cart')}><Ionicons name="arrow-back" size={23} color="#000000" /></Pressable><Text style={s.title}>Checkout</Text></View>
    <KeyboardAvoidingView style={s.keyboard} behavior={Platform.OS==='ios'?'padding':'height'}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <Text style={s.intro}>Review your delivery details and payment preference.</Text>
      <View style={s.sectionCard}>
      <View style={s.sectionHeader}><Ionicons name="location-outline" size={20} color="#000000" /><Text accessibilityRole="header" style={s.heading}>Delivery information</Text></View>
      <Text style={s.sectionHint}>Where should we deliver your order?</Text>
      {!editingAddress && <Pressable accessibilityRole="button" accessibilityLabel="Edit delivery information" accessibilityState={{expanded:editingAddress}} disabled={busy} onPress={()=>setEditingAddress(true)} style={s.addressRow}>
        <View style={s.addressCopy}><Text style={s.recipient}>{values.name}</Text><Text style={s.addressText}>{values.address || 'Add your delivery address'}</Text>{!!values.area && <Text style={s.addressText}>{values.area}</Text>}<Text style={s.addressText}>{values.phone}</Text></View><Ionicons name="create-outline" size={20} color="#000000" />
      </Pressable>}
      {editingAddress && <View style={s.addressEditor}>
        {addresses.isPending && <Text style={s.hint}>Loading saved addresses...</Text>}
        {addresses.isError && <Pressable accessibilityRole="button" onPress={()=>addresses.refetch()}><Text style={s.error}>Could not load saved addresses. Tap to retry.</Text></Pressable>}
        {addresses.data?.map((a:any)=><Pressable key={a.id} disabled={busy} accessibilityRole="button" accessibilityLabel={`Use ${a.label || 'saved address'}`} onPress={()=>chooseAddress(a)} style={s.savedAddress}><Ionicons name="location-outline" size={19} color="#000000" /><Text style={s.savedAddressText}>{a.label}: {a.address}, {a.area}</Text></Pressable>)}
        {(['name','address','area','phone'] as const).map(field=><Controller<Delivery,typeof field> key={field} control={control} name={field} rules={{required:'This field is required',validate:value=>value.trim().length >= (field==='address'?5:field==='name'?2:1) || (field==='address'?'Enter a full delivery address (at least 5 characters), including a street or landmark.':field==='name'?'Enter your full name (at least 2 characters).':'This field is required'),...(field==='phone'?{pattern:{value:/^\+?232[\s-]?\d{8}$/,message:'Enter an 8-digit phone number with country code +232'}}:{})}} render={({field:{value,onChange,onBlur},fieldState:{error}})=><View style={s.deliveryField}><Text style={s.fieldLabel}>{field==='name'?'Full name':field==='address'?'Delivery address':field==='area'?'Delivery area':'Phone number'}</Text><TextInput editable={!busy} accessibilityLabel={field==='name'?'Full name':field==='address'?'Delivery address':field==='area'?'Delivery area':'Phone number'} placeholder={field==='name'?'Enter your full name':field==='address'?'Street, house or landmark':field==='area'?'Enter your delivery area':'+232 76 000 000'} placeholderTextColor="#8992A2" value={value} onChangeText={onChange} onFocus={()=>setFocusedDeliveryField(field)} onBlur={()=>{setFocusedDeliveryField(null);onBlur();}} style={[s.input,focusedDeliveryField===field && s.focusedInput,error && s.invalidInput]} keyboardType={field==='phone'?'phone-pad':'default'} />{error && <Text accessibilityRole="alert" style={s.error}>{error.message}</Text>}</View>} />)}
        <Pressable accessibilityRole="button" disabled={busy} onPress={()=>handleSubmit(()=>setEditingAddress(false))()} style={s.saveAddress}><Text style={s.saveAddressText}>Use this address</Text></Pressable>
      </View>}
      </View>
      <View style={s.sectionCard}>
      <View style={s.sectionHeader}><Ionicons name="wallet-outline" size={20} color="#000000" /><Text accessibilityRole="header" style={s.heading}>Payment method</Text></View>
      <Text style={s.sectionHint}>Choose your preferred payment option.</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Payment method">
        {methods.map(option=><Pressable key={option.id} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{checked:method===option.id,disabled:busy}} disabled={busy} onPress={()=>setPaymentMethod(option.id)} style={({pressed})=>[s.method,method===option.id && s.selectedMethod,{opacity:busy?0.5:pressed?0.7:1}]}><Ionicons name={method===option.id?'radio-button-on':'radio-button-off'} size={24} color={option.color} /><Ionicons name={option.icon} size={25} color={option.color} /><Text style={s.methodName}>{option.label}</Text></Pressable>)}
      </View>
      <Text style={s.methodNote}>{method==='mobile'?'Mobile money payments are simulated. No money is transferred.':'This preference can be selected, but this payment option is not connected yet.'}</Text>
      </View>
      <View style={s.summarySection}><Text accessibilityRole="header" style={s.heading}>Order summary</Text><>{cart.isPending && <ActivityIndicator color="#000000" />}{cart.isError && <Pressable accessibilityRole="button" onPress={()=>cart.refetch()}><Text style={s.error}>Could not load products. Tap to retry.</Text></Pressable>}</>
        {!cart.isPending && !cart.isError && cart.items.length>0 && <CartSummary compact textColor="#000000" pricing={quote?{count:quote.item_count,subtotal:quote.subtotal,deliveryFee:quote.delivery_fee,deliveryDiscount:quote.delivery_discount,total:quote.total,quoted:true}:cartSellerTotals(cart.items)} sellerFees={!quote} />}
        {!cart.isPending && !cart.isError && cart.items.length===0 && <Text style={s.hint}>Your cart is empty. Add products before checkout.</Text>}
      </View>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    </ScrollView>
    {cart.items.length>0 && !cart.isPending && !cart.isError && <View style={s.footer}><Pressable accessibilityRole="button" accessibilityLabel={buttonTitle} accessibilityState={{disabled:busy,busy}} disabled={busy} onPress={()=>handleSubmit(submit,()=>setEditingAddress(true))()} style={({pressed})=>({opacity:busy?0.6:pressed?0.85:1})}><LinearGradient colors={['#16824E','#0B4F35','#08442E']} start={{x:0,y:0}} end={{x:1,y:0}} style={s.action}>{busy?<ActivityIndicator color="white" />:<><Ionicons name="card" size={22} color="white" /><Text style={s.actionText}>{buttonTitle}</Text></>}</LinearGradient></Pressable></View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s=StyleSheet.create({
  root:{flex:1,backgroundColor:'#FFFFFF'},
  keyboard:{flex:1},
  header:{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:20,paddingVertical:12,borderBottomWidth:1,borderBottomColor:'#F0F2F4'},
  backButton:{width:44,height:44,borderRadius:22,backgroundColor:'#F5F7F8',alignItems:'center',justifyContent:'center'},
  title:{fontSize:18,fontWeight:'700',color:'#000000'},
  content:{width:'100%',maxWidth:520,alignSelf:'center',paddingHorizontal:20,paddingTop:20,paddingBottom:24},
  intro:{fontSize:13,lineHeight:20,color:'#667085',marginBottom:20},
  sectionCard:{padding:16,borderWidth:1,borderColor:'#E8ECF0',borderRadius:16,marginBottom:16,backgroundColor:'#FFFFFF'},
  sectionHeader:{flexDirection:'row',alignItems:'center',gap:8,marginBottom:8},
  heading:{fontSize:16,fontWeight:'700',color:'#000000'},
  sectionHint:{fontSize:12,lineHeight:18,color:'#667085',marginBottom:16},
  addressRow:{flexDirection:'row',alignItems:'center',gap:12,padding:14,borderRadius:12,backgroundColor:'#F7F9FB'},
  addressCopy:{flex:1},recipient:{fontSize:14,fontWeight:'600',color:'#000000',marginBottom:4},addressText:{fontSize:13,lineHeight:21,color:'#465164'},
  addressEditor:{marginTop:0},deliveryField:{marginBottom:16},
  fieldLabel:{fontSize:13,fontWeight:'600',color:'#000000',marginBottom:8},
  input:{minHeight:48,borderWidth:1,borderColor:'#DDE3E8',borderRadius:10,paddingHorizontal:12,paddingVertical:12,fontSize:14,color:'#000000',backgroundColor:'#FAFBFC'},
  focusedInput:{borderColor:'#E0E6F4',backgroundColor:'#FFFFFF',boxShadow:'0 0 0 2px #DCE3ED',outlineWidth:0},
  invalidInput:{borderColor:'#C72B56'},
  savedAddress:{flexDirection:'row',alignItems:'center',gap:8,padding:12,marginBottom:12,borderRadius:10,backgroundColor:'#F5F7F8'},savedAddressText:{flex:1,fontSize:13,lineHeight:20,color:'#000000'},
  saveAddress:{alignSelf:'flex-end',minHeight:44,justifyContent:'center',paddingHorizontal:16,borderRadius:10,backgroundColor:'#F0F3F6'},saveAddressText:{fontSize:13,fontWeight:'600',color:'#000000'},
  method:{flexDirection:'row',alignItems:'center',gap:12,minHeight:56,padding:12,borderWidth:1,borderColor:'#E5E9ED',borderRadius:12,marginBottom:10},
  selectedMethod:{borderColor:'#000000',backgroundColor:'#F5F7F8'},methodName:{fontSize:14,fontWeight:'500',color:'#000000',flex:1},
  methodNote:{fontSize:12,lineHeight:18,color:'#667085',marginTop:2},
  hint:{fontSize:12,lineHeight:18,color:'#667085',marginTop:10},
  summarySection:{padding:18,borderRadius:16,backgroundColor:'#F5F7F8'},
  error:{color:'#B42345',fontSize:12,lineHeight:18,marginTop:6},
  footer:{width:'100%',maxWidth:520,alignSelf:'center',paddingHorizontal:20,paddingTop:12,paddingBottom:12,borderTopWidth:1,borderTopColor:'#F0F2F4',backgroundColor:'#FFFFFF'},
  action:{minHeight:48,borderRadius:12,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:10,paddingHorizontal:16,paddingVertical:12},
  actionText:{color:'#FFFFFF',fontSize:15,fontWeight:'700',flexShrink:1,textAlign:'center'},
});
