import React, { useState } from 'react';
import { Modal, View, Text, ScrollView, Pressable, StyleSheet, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { cloudRequest } from '../api/cloud';
import { downloadReceipt, PaymentReceipt } from '../api/receipt';
import { GradientButton } from './GradientButton';
import { ReceiptPaper } from './ReceiptPaper';

export function ReceiptViewer({ orderId, role = 'customer', onClose }: { orderId: string; role?: 'customer' | 'seller'; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const receipt = useQuery<PaymentReceipt>({ queryKey: ['receipt', 'paid-status', role, orderId], queryFn: async () => {
    const result: PaymentReceipt = await cloudRequest(`${role === 'seller' ? '/seller' : ''}/orders/${orderId}/receipt`);
    if (!result.document || !result.html.includes('class="brand"')) throw new Error('The receipt service needs updating. Restart the API, then retry your receipt.');
    if (role === 'customer' && result.document.orderStatus.toLowerCase() === 'processing') {
      return {
        ...result,
        document: { ...result.document, orderStatus: 'Paid' },
        html: result.html.replace(/(<dt>Order status<\/dt><dd><span class="badge )(?:status|paid)(">)processing(<\/span><\/dd>)/i, '$1paid$2Paid$3'),
        lines: result.lines.map(line => /^Order status: processing$/i.test(line) ? 'Order status: Paid' : line),
      };
    }
    return result;
  }, retry: false, refetchOnMount: 'always' });
  async function save() {
    if (!receipt.data || busy) return;
    setBusy(true); setMessage('');
    try { if (await downloadReceipt(receipt.data)) setMessage('Receipt exported. Open the HTML file in a browser to print or save as PDF.'); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save receipt.'); }
    finally { setBusy(false); }
  }
  return <Modal visible animationType="slide" onRequestClose={onClose}><SafeAreaView style={s.root}>
    <View style={s.header}><Text style={s.title}>Payment receipt</Text><Pressable accessibilityRole="button" onPress={onClose} style={s.close}><Text>Close</Text></Pressable></View>
    <ScrollView contentContainerStyle={s.content}>
      {receipt.isPending && <Text>Loading receipt...</Text>}
      {receipt.isError && <><Text accessibilityRole="alert">{receipt.error.message}</Text><GradientButton title="Retry receipt" onPress={() => void receipt.refetch()} /></>}
      {receipt.data && (Platform.OS === 'web'
        ? React.createElement('iframe', { title: 'Payment receipt preview', srcDoc: receipt.data.html, sandbox: '', style: { width: '100%', height: '75vh', minHeight: 540, border: 0, borderRadius: 16, background: 'white' } })
        : <ReceiptPaper data={receipt.data.document} />)}
      {!!message && <Text accessibilityRole="alert" style={s.line}>{message}</Text>}
      {receipt.data && <GradientButton title="Download receipt to print" loading={busy} onPress={() => void save()} />}
    </ScrollView>
  </SafeAreaView></Modal>;
}
const s = StyleSheet.create({ root: { flex: 1, backgroundColor: '#F4F8F6' }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20 }, title: { fontSize: 18, fontWeight: '700', color: '#16824e', flexShrink: 1 }, close: { padding: 12 }, content: { padding: 12, gap: 20, width: '100%', maxWidth: 1000, alignSelf: 'center' }, paper: { backgroundColor: 'white', padding: 20, borderRadius: 16, gap: 8 }, line: { fontSize: 14, lineHeight: 22, color: '#182b23' } });
