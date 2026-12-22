import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../api';

type Settlement = { id: string; order_id: string; status: string; breakdown: { total: string; platform_fee: string }; payouts: { id: string; seller_id: string; amount: string; status: string; failure_code?: string; actual_fee?: string }[] };
export function MonimeSettlements() {
  return null;
  /* Legacy settlement detail panel retained for future dedicated wallet view. */
  /*
  const [offset, setOffset] = useState(0);
  const query = useQuery({ queryKey: ['monime-settlements', offset], queryFn: () => api<{ items: Settlement[] }>(`/admin/payments?limit=25&offset=${offset}`), refetchInterval: 15000 });
  const refresh = useMutation({ mutationFn: (id: string) => api(`/admin/payments/${id}/refresh`, { method: 'POST', body: JSON.stringify({}) }), onSuccess: () => query.refetch() });
  return <section className="payments-list" aria-label="Monime settlement tracking">
    <h2>Monime collections and seller payouts</h2>
    <p>The platform fee stays in the Monime account. A paid order and a completed seller payout are tracked separately.</p>
    {(query.error || refresh.error) && <p role="alert">{query.error?.message || refresh.error?.message}</p>}
    {query.isPending && <p>Loading settlements…</p>}
    {query.data?.items.length === 0 && <p>No Monime payments on this page.</p>}
    {query.data?.items.map(row => <article key={row.id} className="panel" style={{ padding: 20, marginBottom: 12 }}>
      <strong>Order {row.order_id}</strong><p>Collection: {row.status} · Buyer total: SLE {row.breakdown.total} · Platform fee: SLE {row.breakdown.platform_fee}</p>
      <table><thead><tr><th>Seller</th><th>Amount to wallet</th><th>Payout status</th><th>Issue</th></tr></thead><tbody>{row.payouts.map(p => <tr key={p.id}><td>{p.seller_id}</td><td>SLE {p.amount}</td><td>{p.status}</td><td>{p.failure_code || '—'}</td></tr>)}</tbody></table>
      {row.payouts.some(p => ['failed', 'review'].includes(p.status)) && <p role="alert">Reconcile the payout with Monime before issuing any replacement transfer.</p>}
      <button className="secondary-button" disabled={refresh.isPending} onClick={() => refresh.mutate(row.id)}>Verify with Monime</button>
    </article>)}
    <button className="secondary-button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset-25))}>Previous</button>
    <button className="secondary-button" disabled={(query.data?.items.length || 0) < 25} onClick={() => setOffset(offset+25)}>Next</button>
  </section>;
  */
}
