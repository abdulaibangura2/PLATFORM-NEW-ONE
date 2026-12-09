import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../api';

export function ConfirmOrderButton({ order }: { order: { id: string; status: string; payment_status: string } }) {
  const cache = useQueryClient();
  const confirm = useMutation({
    mutationFn: () => api(`/admin/orders/${order.id}/confirm`, { method: 'POST', body: '{}' }),
    onSuccess: async () => {
      await Promise.all(['admin-orders', 'admin-orders-all-counts', 'admin-order-detail', 'admin-dashboard-orders', 'admin-dashboard-report', 'admin-report-orders', 'admin-report-metadata', 'admin-payment-orders', 'admin-overview', 'admin-notifications'].map(key => cache.invalidateQueries({ queryKey: [key] })));
    },
  });
  if (order.status !== 'pending_confirmation' || order.payment_status !== 'paid') return null;
  return <span className="confirm-order-control"><button type="button" className="secondary-button confirm-order-button" aria-label={`Confirm order ${order.id}`} disabled={confirm.isPending} onClick={() => confirm.mutate()}><CheckCircle2 size={16} />{confirm.isPending ? 'Confirming…' : 'Confirm order'}</button>{confirm.error && <span role="alert" className="confirm-order-error">{confirm.error.message}</span>}</span>;
}
