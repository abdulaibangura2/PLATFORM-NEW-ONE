import { Platform } from 'react-native';
export type ReceiptSummary = { label: string; value: string }[];
export type ReceiptDocument = {
  title: string; reference: string; created: string; recorded: string;
  paymentStatus: string; orderStatus: string; provider: string; paymentPhone: string;
  buyer: string; contact: string; address: string; scope: string;
  sellers: { name: string; status: string; items: { name: string; quantity: number; unitPrice: string; total: string }[]; summary: ReceiptSummary }[];
  summary: ReceiptSummary; totalLabel: string; total: string;
};
export type PaymentReceipt = { filename: string; html: string; lines: string[]; total: string; currency: string; document: ReceiptDocument };

export async function downloadReceipt(receipt: PaymentReceipt): Promise<boolean> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([receipt.html], { type: 'text/html;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = receipt.filename;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  }
  const fs = await import('expo-file-system/legacy');
  if (Platform.OS === 'android') {
    const permission = await fs.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) return false;
    const uri = await fs.StorageAccessFramework.createFileAsync(permission.directoryUri, receipt.filename, 'text/html');
    await fs.writeAsStringAsync(uri, receipt.html, { encoding: fs.EncodingType.UTF8 });
    return true;
  }
  const sharing = await import('expo-sharing');
  if (!fs.cacheDirectory || !await sharing.isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
  const uri = fs.cacheDirectory + receipt.filename;
  await fs.writeAsStringAsync(uri, receipt.html, { encoding: fs.EncodingType.UTF8 });
  await sharing.shareAsync(uri, { mimeType: 'text/html', UTI: 'public.html', dialogTitle: 'Save receipt' });
  return true;
}
