import { CreditCard, MapPin, Package, ReceiptText, Store, UserRound } from 'lucide-react';
import './OrderDetails.css';

export type OrderDetail = {
  id: string; status: string; payment_status: string; created_at?: string; paid_at?: string;
  subtotal: string; delivery_fee: string; delivery_discount: string; total: string; active_total: string;
  address: { name: string; phone?: string; address?: string; area?: string };
  sellers: {
    seller_id: string; seller_name: string; status: string; subtotal: string; delivery_fee: string;
    delivery_discount: string; commission: string; pending_earnings: string;
    items: { product_id: string; quantity: number; unit_price: string; subtotal: string;
      product: { name: string; description?: string; condition?: string; location?: string } }[];
  }[];
};
const amount = (value: string) => `SLE ${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const label = (value: string) => value === 'processing' ? 'Paid' : value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
function date(value?: string) {
  if (!value) return 'Not recorded';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Not recorded' : parsed.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
function Status({ value }: { value: string }) {
  return <span className={`od-status od-status-${value}`}>{label(value)}</span>;
}
function Row({ title, value }: { title: string; value: string }) {
  return <div className="od-money-row"><dt>{title}</dt><dd>{amount(value)}</dd></div>;
}

export function OrderDetails({ order, onReceipt }: { order: OrderDetail; onReceipt: () => void }) {
  const paid = order.payment_status === 'paid';
  return <div className="od-content">
    <section className="od-overview" aria-label="Order overview">
      <div className="od-order-heading"><span className="od-icon"><Package size={23} /></span><div><p className="od-eyebrow">ORDER REFERENCE</p><h3>#{order.id.slice(0, 8).toUpperCase()}</h3></div><Status value={order.status} /></div>
      <p className="od-reference">{order.id}</p>
      <div className="od-dates"><span>Placed <strong>{date(order.created_at)}</strong></span><span>Payment recorded <strong>{date(order.paid_at)}</strong></span></div>
    </section>

    <div className="od-contact-grid">
      <section className="od-card"><h3><UserRound size={17} />Buyer</h3><strong>{order.address.name || 'Not recorded'}</strong><p>{order.address.phone || 'No contact number recorded'}</p></section>
      <section className="od-card"><h3><MapPin size={17} />Delivery address</h3><strong>{order.address.address || 'Not recorded'}</strong><p>{order.address.area || 'No area recorded'}</p></section>
    </div>

    <section aria-label="Order items" className="od-sellers">
      <div className="od-section-heading"><h3>Items & fulfilment</h3><span>{order.sellers.length} {order.sellers.length === 1 ? 'seller' : 'sellers'}</span></div>
      {order.sellers.map(seller => <section key={seller.seller_id} className="od-seller">
        <header><h4><Store size={17} />{seller.seller_name}</h4><Status value={seller.status} /></header>
        <div className="od-table-wrap"><table className="od-items"><caption className="sr-only">Products from {seller.seller_name}</caption><thead><tr><th scope="col">Product</th><th scope="col">Qty</th><th scope="col">Unit price</th><th scope="col">Subtotal</th></tr></thead><tbody>
          {seller.items.map(item => <tr key={item.product_id}><th scope="row"><strong>{item.product.name}</strong><span>{[item.product.condition, item.product.location].filter(Boolean).join(' · ')}</span>{item.product.description && <details><summary>Product description</summary><p>{item.product.description}</p></details>}</th><td>{item.quantity}</td><td>{amount(item.unit_price)}</td><td>{amount(item.subtotal)}</td></tr>)}
        </tbody></table></div>
        <dl className="od-seller-totals"><Row title="Products" value={seller.subtotal} /><Row title="Delivery" value={seller.delivery_fee} /><Row title="Delivery discount" value={seller.delivery_discount} /><Row title="Commission (5%)" value={seller.commission} /><Row title="Seller share after commission" value={seller.pending_earnings} /></dl>
        {seller.status === 'cancelled' && <p className="od-cancelled-note">These items are excluded from the active order amount.</p>}
      </section>)}
      {!order.sellers.length && <p className="od-empty">No seller items available for this order.</p>}
    </section>

    <section className="od-payment" aria-label="Payment summary">
      <div className="od-section-heading"><h3><CreditCard size={18} />Payment summary</h3><Status value={order.payment_status} /></div>
      <dl><Row title="Product subtotal" value={order.subtotal} /><Row title="Delivery fee" value={order.delivery_fee} /><Row title="Delivery discount" value={order.delivery_discount} /><Row title="Original order total" value={order.total} /><div className="od-grand-total"><dt>{paid ? 'Recorded payment total' : 'Current order amount'}</dt><dd>{amount(order.active_total)}</dd></div></dl>
      <div className="od-payment-footer"><p>{paid ? 'Payment is recorded for this order.' : 'Payment has not been recorded.'}</p><button className="secondary-button" disabled={!paid} onClick={onReceipt}><ReceiptText size={16} />View receipt</button></div>
    </section>
  </div>;
}
