import { decimalMoney } from '../api/money';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme';

const currency = (value: string | number) => `NLE ${decimalMoney(value)}`;

export function CartSummary({pricing, sellerFees = false, compact = false, textColor}:{sellerFees?:boolean;compact?:boolean;textColor?:string;pricing:{count:number;subtotal:number|string;deliveryFee:number|string;deliveryDiscount?:number|string;total:number|string;quoted?:boolean}}) {
 return <View style={[s.summary,compact && {marginTop:8}]}>
  <View style={s.row}><Text style={[s.label,compact && {fontSize:15,color:'#10113C'},textColor ? {color:textColor} : undefined]}>{compact?'Subtotal':`Product subtotal (${pricing.count} items)`}</Text><Text style={[s.value,compact && {fontSize:15,color:'#10113C'},textColor ? {color:textColor} : undefined]}>{currency(pricing.subtotal)}</Text></View>
  <View style={s.row}><Text style={[s.label,compact && {fontSize:15,color:'#10113C'},textColor ? {color:textColor} : undefined]}>Delivery fee</Text><Text style={[s.value,compact && {fontSize:15,color:'#10113C'},textColor ? {color:textColor} : undefined]}>{currency(pricing.deliveryFee)}</Text></View>
  {!sellerFees && <View style={s.row}><Text style={[s.label,compact && {fontSize:15,color:'#10113C'},textColor ? {color:textColor} : undefined]}>Delivery discount</Text><Text style={[s.value,s.saving,textColor ? {color:textColor} : undefined]}>{currency(pricing.deliveryDiscount ?? 0)}</Text></View>}
  <View style={[s.row,s.totalRow]}><Text style={[s.total,compact && {fontSize:18,color:'#10113C'},textColor ? {color:textColor} : undefined]}>{compact?'Total':sellerFees?'Total':pricing.quoted?'Final total':'Product subtotal'}</Text><Text style={[s.total,compact && {fontSize:18,color:'#10113C'},textColor ? {color:textColor} : undefined]}>{currency(pricing.total)}</Text></View>
  {!sellerFees && !compact && <Text style={[s.hint,textColor ? {color:textColor} : undefined]}>{pricing.quoted?'Payment status: Unpaid. No payment will be collected.':'Enter a supported delivery address at checkout to confirm the delivery fee and final total.'}</Text>}
 </View>;
}

const s = StyleSheet.create({
  summary: { marginTop: 26 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 10, flexWrap: 'wrap' },
  label: { fontSize: 16, color: colors.muted },
  value: { fontSize: 16, fontWeight: '700', color: colors.navy },
  saving: { color: '#16824e' },
  hint: { fontSize: 12, lineHeight: 18, color: colors.muted, marginBottom: 8 },
  totalRow: { borderTopWidth: 1, borderTopColor: '#edf0f7', marginTop: 12, paddingTop: 20 },
  total: { fontSize: 20, fontWeight: '800', color: colors.navy }
});
