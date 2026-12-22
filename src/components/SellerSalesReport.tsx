import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { cloudRequest } from '../api/cloud';
import { decimalMoney } from '../api/money';
import { useAppStore } from '../store/useAppStore';

type Report = {
  paid_revenue: string; paid_commission: string; unpaid_product_total: string;
  pending_commission: string; pending_earnings: string;
  order_groups: string; cancelled_groups: string; products: number;
  active_auctions: number; open_disputes: string; payments_integrated: boolean;
};
type Icon = React.ComponentProps<typeof Ionicons>['name'];

function AmountRow({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return <View style={[s.amountRow, last && s.lastRow]}><Text style={s.rowLabel}>{label}</Text><Text style={s.rowValue}>SLE {decimalMoney(value)}</Text></View>;
}

function Metric({ icon, label, value }: { icon: Icon; label: string; value: string | number }) {
  return <View style={s.metric}><View style={s.metricIcon}><Ionicons name={icon} size={20} color="#33724D" /></View><Text style={s.metricValue}>{Number(value).toLocaleString('en-US')}</Text><Text style={s.metricLabel}>{label}</Text></View>;
}

export function SellerSalesReport() {
  const email = useAppStore(state => state.email);
  const query = useQuery<Report>({ queryKey: ['seller-report', email], queryFn: () => cloudRequest('/seller/reports'), staleTime: 30_000 });
  const report = query.data;
  return <View style={s.root}>
    <View style={s.toolbar}><View style={s.flex}><Text style={s.eyebrow}>BUSINESS OVERVIEW</Text><Text style={s.subtitle}>All-time performance</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Refresh sales report" accessibilityState={{ disabled: query.isFetching }} disabled={query.isFetching} onPress={() => void query.refetch()} style={({ pressed }) => [s.refresh, pressed && s.pressed]}>{query.isFetching ? <ActivityIndicator size="small" color="#226C48" /> : <Ionicons name="refresh-outline" size={18} color="#226C48" />}<Text style={s.refreshText}>Refresh</Text></Pressable></View>

    {query.isPending && <View style={s.state}><ActivityIndicator color="#16824E" /><Text accessibilityLiveRegion="polite" style={s.body}>Loading your sales report…</Text></View>}
    {query.isError && <View style={s.error}><Ionicons name="alert-circle-outline" size={22} color="#9B443B" /><View style={s.flex}><Text accessibilityRole="alert" style={s.errorTitle}>{report ? 'Could not refresh this report' : 'Your report could not load'}</Text><Text style={s.body}>{report ? 'Showing the last loaded figures. Tap Refresh to try again.' : 'Check your connection, then tap Refresh to try again.'}</Text></View></View>}

    {report && <>
      <View style={s.revenue}><View style={s.revenueHeader}><View style={s.revenueIcon}><Ionicons name="trending-up-outline" size={22} color="#E4F2E8" /></View><Text style={s.revenueLabel}>RECORDED PRODUCT SALES</Text></View><Text style={s.revenueValue}>SLE {decimalMoney(report.paid_revenue)}</Text><Text style={s.revenueCaption}>Paid orders · before platform commission</Text><View style={s.revenueFooter}><Ionicons name="information-circle-outline" size={16} color="#C6DFCE" /><Text style={s.revenueNote}>Excludes delivery charges and cancelled orders.</Text></View></View>

      {Number(report.order_groups) === 0 && <View style={s.empty}><Ionicons name="receipt-outline" size={24} color="#54755C" /><View style={s.flex}><Text style={s.sectionTitle}>Your first sale starts here</Text><Text style={s.body}>Your sales and order activity will appear here when customers place orders.</Text></View></View>}

      <View style={s.sectionHeader}><Text accessibilityRole="header" style={s.sectionTitle}>Your business at a glance</Text><Text style={s.caption}>Current totals</Text></View>
      <View style={s.metrics}><Metric icon="receipt-outline" label="Total orders" value={report.order_groups} /><Metric icon="cube-outline" label="Listed products" value={report.products} /><Metric icon="hammer-outline" label="Live auctions" value={report.active_auctions} /></View>

      <View style={s.card}><View style={s.cardHeading}><View style={s.smallIcon}><Ionicons name="wallet-outline" size={20} color="#33724D" /></View><View style={s.flex}><Text accessibilityRole="header" style={s.sectionTitle}>Paid sales breakdown</Text><Text style={s.caption}>Recorded payments</Text></View></View><AmountRow label="Product sales" value={report.paid_revenue} /><AmountRow label="Platform commission" value={report.paid_commission} last /><Text style={s.cardNote}>The 5% platform benefit is deducted from product sales. Delivery fees belong to the admin account.</Text></View>

      <View style={s.card}><View style={s.cardHeading}><View style={[s.smallIcon, s.amberIcon]}><Ionicons name="time-outline" size={20} color="#916520" /></View><View style={s.flex}><Text accessibilityRole="header" style={s.sectionTitle}>Awaiting payment</Text><Text style={s.caption}>Pending amounts · not recorded sales</Text></View></View><AmountRow label="Unpaid product total" value={report.unpaid_product_total} /><AmountRow label="Pending commission" value={report.pending_commission} /><AmountRow label="Pending seller share" value={report.pending_earnings} last /><Text style={s.cardNote}>Pending amounts are separate from paid sales and may change if orders are cancelled.</Text></View>

      <View style={s.card}><Text accessibilityRole="header" style={s.sectionTitle}>Order activity</Text><View style={s.amountRow}><Text style={s.rowLabel}>Cancelled orders</Text><Text style={s.count}>{Number(report.cancelled_groups).toLocaleString('en-US')}</Text></View><View style={[s.amountRow, s.lastRow]}><Text style={s.rowLabel}>Open disputes</Text><Text style={[s.count, Number(report.open_disputes) > 0 && s.attention]}>{Number(report.open_disputes).toLocaleString('en-US')}</Text></View><Text style={s.cardNote}>Total orders include cancelled orders.</Text></View>

      {report.payments_integrated && <View style={s.notice}><Ionicons name="information-circle-outline" size={21} color="#627568" /><View style={s.flex}><Text style={s.noticeTitle}>Monime settlement tracking</Text><Text style={s.body}>Seller payouts are sent to the registered phone and remain visible here until Monime confirms completion.</Text></View></View>}
      {query.dataUpdatedAt > 0 && <Text style={s.updated}>Last updated {new Date(query.dataUpdatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>}
    </>}
  </View>;
}

const s = StyleSheet.create({
  root: { gap: 16, width: '100%', maxWidth: 720, alignSelf: 'center', paddingBottom: 8 },
  flex: { flex: 1, minWidth: 0 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  eyebrow: { fontSize: 10, letterSpacing: 1.3, fontWeight: '700', color: '#54755C' },
  subtitle: { fontSize: 13, color: '#718177', marginTop: 6 },
  refresh: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#EFF5ED', flexDirection: 'row', gap: 6, alignItems: 'center' },
  refreshText: { color: '#226C48', fontSize: 12, fontWeight: '600' },
  pressed: { opacity: 0.65 },
  revenue: { backgroundColor: '#164F38', borderRadius: 22, padding: 20, gap: 13 },
  revenueHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  revenueIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#FFFFFF15', alignItems: 'center', justifyContent: 'center' },
  revenueLabel: { flex: 1, color: '#D6EBDE', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  revenueValue: { color: '#FFFFFF', fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
  revenueCaption: { fontSize: 12, color: '#D6EBDE', lineHeight: 19 },
  revenueFooter: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, borderTopWidth: 1, borderTopColor: '#FFFFFF25', paddingTop: 12 },
  revenueNote: { flex: 1, fontSize: 11, color: '#C6DFCE', lineHeight: 17 },
  sectionHeader: { gap: 3, marginTop: 5 },
  sectionTitle: { color: '#20392C', fontSize: 15, fontWeight: '700', lineHeight: 21 },
  caption: { fontSize: 11, lineHeight: 17, color: '#718177', marginTop: 2 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: { flex: 1, minWidth: 82, padding: 12, borderRadius: 16, backgroundColor: '#F5F8F2', borderWidth: 1, borderColor: '#E5ECE1', gap: 8 },
  metricIcon: { paddingBottom: 3 },
  metricValue: { color: '#20392C', fontSize: 23, fontWeight: '700' },
  metricLabel: { color: '#627568', fontSize: 11, lineHeight: 16 },
  card: { borderWidth: 1, borderColor: '#E3EAE0', borderRadius: 18, padding: 16, backgroundColor: '#FFFFFF' },
  cardHeading: { flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 10 },
  smallIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#EFF5EC', alignItems: 'center', justifyContent: 'center' },
  amberIcon: { backgroundColor: '#FBF3E4' },
  amountRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 12, rowGap: 6, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#EEF2EA' },
  lastRow: { borderBottomWidth: 0 },
  rowLabel: { color: '#627568', fontSize: 13, lineHeight: 20, flexGrow: 1, flexShrink: 1 },
  rowValue: { color: '#20392C', fontSize: 14, fontWeight: '600', flexShrink: 1 },
  count: { color: '#20392C', fontSize: 15, fontWeight: '700' },
  attention: { color: '#916520' },
  cardNote: { color: '#718177', fontSize: 11, lineHeight: 17, paddingTop: 8 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, backgroundColor: '#F0F5EF', borderRadius: 14 },
  noticeTitle: { fontSize: 12, color: '#425F4C', fontWeight: '700', marginBottom: 4 },
  body: { fontSize: 12, lineHeight: 19, color: '#627568' },
  updated: { fontSize: 10, color: '#7B887F', textAlign: 'center' },
  state: { alignItems: 'center', paddingVertical: 36, gap: 14 },
  error: { flexDirection: 'row', gap: 10, padding: 16, backgroundColor: '#FCF1ED', borderRadius: 14 },
  errorTitle: { color: '#9B443B', fontSize: 13, fontWeight: '600', marginBottom: 4 },
  empty: { flexDirection: 'row', gap: 12, padding: 16, borderRadius: 16, backgroundColor: '#F5F8F2' },
});
