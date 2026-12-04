import React from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { ReceiptDocument, ReceiptSummary } from '../api/receipt';

function Field({ label, value, badge = false }: { label: string; value: string; badge?: boolean }) {
  return <View style={s.field}><Text style={s.label}>{label}</Text><Text selectable style={[s.value, badge && s.badge, badge && value === 'Paid' && s.paid]}>{value}</Text></View>;
}

function Summary({ rows }: { rows: ReceiptSummary }) {
  return <>{rows.map(row => <View key={row.label} style={[s.sumRow, row.label === 'Seller earnings' && s.earnings]}><Text style={s.sumLabel}>{row.label}</Text><Text selectable style={s.sumValue}>{row.value}</Text></View>)}</>;
}

export function ReceiptPaper({ data }: { data: ReceiptDocument }) {
  const wide = useWindowDimensions().width >= 650;
  return <View style={s.paper}>
    <LinearGradient colors={['#00432B', '#006B35']} style={s.brand}>
      <View style={s.logo}><Ionicons name="hammer" size={36} color="white" /></View>
      <View style={s.brandCopy}><Text style={s.brandTitle}>ONLINE AUCTION PLATFORM</Text><Text style={s.tagline}>Buy • Sell • Bid • Auction</Text></View>
    </LinearGradient>
    <View style={s.content}>
      <View style={s.titleRow}><View style={s.rule} /><Ionicons name="receipt-outline" size={27} color="#005333" /><Text accessibilityRole="header" style={s.title}>{data.title.toUpperCase()}</Text><View style={s.rule} /></View>
      <View style={s.notice}><Ionicons name="information-circle" size={23} color="#00831B" /><Text style={s.noticeText}>Simulation payment: no money was transferred.</Text></View>
      {!!data.scope && <Text style={s.scope}>{data.scope}</Text>}
      <View style={[s.metadata, wide && s.columns]}>
        <View style={s.column}>{[['Receipt / order reference', data.reference], ['Order created', data.created], ['Payment recorded', data.recorded]].map(([label, value]) => <View key={label} style={s.reference}><Text style={s.label}>{label}</Text><Text selectable style={s.referenceValue}>{value}</Text></View>)}</View>
        <View style={s.column}><Field label="Payment status" value={data.paymentStatus} badge /><Field label="Order status" value={data.orderStatus} badge /><Field label="Provider" value={data.provider} /><Field label="Payment phone" value={data.paymentPhone} /></View>
      </View>
      <View style={[s.parties, wide && s.columns]}>
        <View style={s.party}><Text accessibilityRole="header" style={s.partyTitle}>Buyer information</Text><View style={s.partyBody}><Field label="Buyer" value={data.buyer} /><Field label="Contact" value={data.contact} /><Field label="Delivery address" value={data.address} /></View></View>
        <View style={s.party}><Text accessibilityRole="header" style={s.partyTitle}>Seller information</Text><View style={s.partyBody}>{data.sellers.length ? data.sellers.map((seller, i) => <View key={i} style={i > 0 && s.nextSeller}><Field label="Seller" value={seller.name} /><Field label="Fulfilment" value={seller.status} badge /></View>) : <Text>No active seller items.</Text>}</View></View>
      </View>
      {data.sellers.map((seller, sellerIndex) => <View key={sellerIndex} style={s.items}>
        <View style={s.itemsHeader}><Ionicons name="cube-outline" size={22} color="white" /><Text accessibilityRole="header" style={s.itemsTitle}>Order items</Text></View>
        <Text style={s.sellerName}>{seller.name}</Text>
        <View style={[s.tableRow, s.tableHeader]}><Text style={[s.tableLabel, s.product]}>Product</Text><Text style={[s.tableLabel, s.qty]}>Qty</Text><Text style={[s.tableLabel, s.price]}>Unit price</Text><Text style={[s.tableLabel, s.price]}>Total</Text></View>
        {seller.items.map((item, i) => <View key={i} style={s.tableRow}><Text selectable style={[s.product, s.productName]}>{i + 1}. {item.name}</Text><Text style={s.qty}>{item.quantity}</Text><Text selectable style={s.price}>{item.unitPrice}</Text><Text selectable style={[s.price, s.bold]}>{item.total}</Text></View>)}
        {data.sellers.length > 1 && <View style={s.sellerSummary}><Summary rows={seller.summary} /></View>}
      </View>)}
      {!data.sellers.length && <Text style={s.scope}>No active items. Cancelled items are excluded.</Text>}
      <View style={s.summary}><View style={s.summaryTitle}><Ionicons name="cart-outline" size={28} color="#005333" /><Text accessibilityRole="header" style={s.summaryHeading}>Payment summary</Text></View><Summary rows={data.summary} /><View style={s.total}><Text style={s.totalLabel}>{data.totalLabel}</Text><Text selectable style={s.totalValue}>{data.total}</Text></View></View>
      <View style={s.warning}><Ionicons name="information-circle" size={23} color="#9D7010" /><Text style={s.warningText}>Cancelled items are excluded. This is not a bank or mobile-money transfer receipt.</Text></View>
      <View style={s.footer}><View><Text style={s.footerBrand}>ONLINE AUCTION PLATFORM</Text><Text style={s.scope}>Buy • Sell • Bid • Auction</Text></View><View><Text style={s.label}>Receipt date</Text><Text selectable style={s.scope}>{data.recorded}</Text></View></View>
    </View>
  </View>;
}

const s = StyleSheet.create({
  paper: { backgroundColor: '#FFF', borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#C9DBCF' },
  brand: { padding: 20, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 6, borderBottomColor: '#79D317' },
  logo: { padding: 8, borderWidth: 2, borderColor: '#FFF', borderRadius: 14 }, brandCopy: { flex: 1 },
  brandTitle: { fontSize: 20, fontWeight: '800', color: '#FFF' }, tagline: { fontSize: 14, color: '#FFF', marginTop: 6 },
  content: { padding: 16, gap: 16 }, titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, rule: { height: 1, flex: 1, backgroundColor: '#005333' },
  title: { fontSize: 23, fontWeight: '800', color: '#005333', textAlign: 'center', flexShrink: 1 },
  notice: { backgroundColor: '#DDF5DD', borderRadius: 12, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }, noticeText: { flex: 1, fontWeight: '700', fontSize: 14, color: '#163D21' },
  metadata: { borderWidth: 1, borderColor: '#D6DFDB', borderRadius: 12, padding: 14, gap: 18, backgroundColor: '#F8FAF9' }, columns: { flexDirection: 'row' }, column: { flex: 1, gap: 10 },
  reference: { gap: 3 }, referenceValue: { fontSize: 13, color: '#203B2C' }, field: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 10 },
  label: { fontSize: 13, fontWeight: '700', color: '#203B2C', flexShrink: 1 }, value: { flex: 1, fontSize: 13, color: '#203B2C', textAlign: 'right' },
  badge: { backgroundColor: '#E2F0FF', color: '#1265AD', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3, fontWeight: '700', overflow: 'hidden' }, paid: { color: '#FFF', backgroundColor: '#008521' },
  parties: { gap: 14 }, party: { flex: 1, borderRadius: 12, backgroundColor: '#F3F6F4', overflow: 'hidden' }, partyTitle: { backgroundColor: '#D7EFDB', padding: 10, color: '#054B2E', fontSize: 18, fontWeight: '700' }, partyBody: { padding: 12 }, nextSeller: { borderTopWidth: 1, borderTopColor: '#D6DFDB', paddingTop: 10 },
  items: { borderWidth: 1, borderColor: '#D6DFDB', borderRadius: 12, overflow: 'hidden' }, itemsHeader: { backgroundColor: '#005B36', padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }, itemsTitle: { color: '#FFF', fontSize: 20, fontWeight: '700' }, sellerName: { padding: 10, color: '#426451', fontSize: 13 },
  tableRow: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 14, gap: 5, borderTopWidth: 1, borderTopColor: '#DCE3DF', alignItems: 'center' }, tableHeader: { backgroundColor: '#D1EFD2' }, tableLabel: { fontWeight: '700' }, product: { flex: 2, color: '#13291F', fontSize: 12 }, productName: { fontWeight: '700' }, qty: { flex: 0.5, textAlign: 'center', fontSize: 12, color: '#13291F' }, price: { flex: 1.35, textAlign: 'right', fontSize: 12, color: '#13291F' }, bold: { fontWeight: '700' },
  sellerSummary: { padding: 8, backgroundColor: '#F8FBF8' }, summary: { gap: 4 }, summaryTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 14, backgroundColor: '#E0F3E3', borderRadius: 12, marginBottom: 8 }, summaryHeading: { fontSize: 21, fontWeight: '700', color: '#005333' },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, padding: 8, borderBottomWidth: 1, borderBottomColor: '#DCE3DF' }, sumLabel: { flex: 1, color: '#203B2C', fontSize: 14 }, sumValue: { color: '#203B2C', fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'right' }, earnings: { backgroundColor: '#DBF8CA', borderRadius: 8, borderBottomWidth: 0 },
  total: { backgroundColor: '#006331', padding: 14, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 4 }, totalLabel: { color: '#FFF', fontWeight: '700', fontSize: 16, flexShrink: 1 }, totalValue: { color: '#FFF', fontSize: 23, fontWeight: '800' },
  warning: { padding: 12, backgroundColor: '#FFF2C1', borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }, warningText: { color: '#493C17', fontSize: 12, lineHeight: 18, flex: 1 }, footer: { gap: 14, paddingVertical: 8 }, footerBrand: { color: '#005333', fontSize: 15, fontWeight: '800' }, scope: { fontSize: 12, lineHeight: 18, color: '#426451' },
});
