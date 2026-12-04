import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { Modal } from './Modal';
import './TransactionReceipt.css';

type Receipt = { filename: string; html: string; lines: string[] };

// Scale only the dashboard preview; keep the exported receipt at print size.
function previewHtml(html: string) {
  return html.replace('</head>', '<style>body{zoom:.6}main{margin:10px auto}@media(max-width:400px){body{zoom:.7}}</style></head>');
}
export function TransactionReceipt({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const receipt = useQuery<Receipt>({ queryKey: ['admin-receipt', 'designed', orderId], queryFn: async () => {
    const result = await api<Receipt>(`/admin/orders/${orderId}/receipt`);
    if (!result.html.includes('class="brand"')) throw new Error('The receipt service needs updating. Restart the API, then retry your receipt.');
    return result;
  }, retry: false, refetchOnMount: 'always' });
  const [error, setError] = useState('');
  function download() {
    if (!receipt.data) return;
    try {
      setError('');
      const url = URL.createObjectURL(new Blob([receipt.data.html], { type: 'text/html;charset=utf-8' }));
      const link = document.createElement('a'); link.href = url; link.download = receipt.data.filename;
      document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch { setError('Could not download receipt. Please try again.'); }
  }
  return <Modal title="Transaction receipt" className="receipt-modal" onClose={onClose}>
    {receipt.isPending && <p>Loading receipt...</p>}
    {receipt.isError && <><p role="alert">{receipt.error.message}</p><button className="secondary-button" onClick={() => void receipt.refetch()}>Retry</button></>}
    {receipt.data && <><iframe title="Transaction receipt preview" srcDoc={previewHtml(receipt.data.html)} sandbox="" className="receipt-preview" /><button className="primary-button" onClick={download}>Download receipt to print</button><p>Open the downloaded HTML receipt in your browser, then choose Print or Save as PDF.</p></>}
    {error && <p role="alert">{error}</p>}
  </Modal>;
}
