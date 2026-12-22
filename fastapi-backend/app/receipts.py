"""Printable receipts built only from authorized, persisted order snapshots."""
from decimal import Decimal
from datetime import datetime, timezone
from .receipt_layout import render_receipt


def receipt_date(value):
    if not value:
        return 'Not recorded'
    try:
        parsed = value if isinstance(value, datetime) else datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        if parsed.tzinfo is None:
            return str(value)  # Do not invent a timezone for legacy values.
        return parsed.astimezone(timezone.utc).strftime('%d %b %Y, %H:%M:%S UTC')
    except ValueError:
        return str(value)


def receipt_status(value):
    return 'Paid' if value == 'processing' else value.replace('_', ' ').title()


def receipt_document(order, role):
    groups = [g for g in order['sellers'] if g['status'] != 'cancelled']
    amount = lambda value: f"SLE {Decimal(str(value)):,.2f}"
    total = sum((Decimal(g['subtotal']) if role == 'seller' else Decimal(g['subtotal']) + Decimal(g['delivery_fee']) - Decimal(g['delivery_discount']) for g in groups), Decimal('0'))
    details = order.get('payment_details') or {}
    provider = {'orange': 'OrangeMoney', 'afri': 'Afrimoney'}.get(details.get('provider'), 'Not recorded')
    address = order['address']
    lines = [
        'ONLINE AUCTION PLATFORM',
        'PAYMENT RECEIPT' if role != 'seller' else 'SELLER TRANSACTION RECEIPT',
        f"Receipt / order reference: {order['id']}",
        f"Order created: {order['created_at']}",
        f"Payment recorded: {order.get('paid_at') or 'Not recorded'}",
        f"Payment status: {order['payment_status']}",
        f"Order status: {receipt_status(order['status'])}",
        f"Provider: {provider}",
        f"Payment phone: {'ending ' + details['phone_last4'] if details.get('phone_last4') else 'Not recorded'}",
        f"Buyer: {address.get('name', '')}",
        f"Contact: {address.get('phone', '')}",
        f"Delivery address: {address.get('address', '')}, {address.get('area', '')}",
    ]
    if role == 'seller':
        lines.append('This receipt covers your products only.')
    for group in groups:
        lines += ['', f"Seller: {group['seller_name']}", f"Fulfilment: {receipt_status(group['status'])}"]
        for item in group['items']:
            lines.append(f"{item['product']['name']} | Qty {item['quantity']} | Unit {amount(item['unit_price'])} | Total {amount(item['subtotal'])}")
        lines += [f"Products: {amount(group['subtotal'])}", f"Delivery: {amount(group['delivery_fee'])}", f"Delivery discount: {amount(group['delivery_discount'])}"]
        if role in ('admin', 'seller'):
            label = 'Platform fee (paid by buyer)' if group.get('buyer_funded_fees') else 'Platform commission (5%)'
            lines += [f"{label}: {amount(group['commission'])}", f"Seller earnings: {amount(group['seller_earnings'])}"]
    lines += ['', f"{'Seller transaction total' if role == 'seller' else 'Recorded payment total'}: {amount(total)}", 'Cancelled items are excluded. This is not a bank or mobile-money transfer receipt.']
    def summary(selected):
        fields = [('Products', 'subtotal'), ('Delivery', 'delivery_fee'), ('Delivery discount', 'delivery_discount')]
        if role in ('admin', 'seller'):
            fields += [('Platform fee (paid by buyer)' if any(g.get('buyer_funded_fees') for g in selected) else 'Platform commission (5%)', 'commission'), ('Seller earnings', 'seller_earnings')]
        return [{'label': label, 'value': amount(sum((Decimal(g[key]) for g in selected), Decimal('0')))} for label, key in fields]

    document = {
        'title': 'Seller transaction receipt' if role == 'seller' else 'Payment receipt',
        'reference': str(order['id']),
        'created': receipt_date(order['created_at']), 'recorded': receipt_date(order.get('paid_at')),
        'paymentStatus': order['payment_status'].replace('_', ' ').title(),
        'orderStatus': receipt_status(order['status']),
        'provider': provider,
        'paymentPhone': 'Ending ' + details['phone_last4'] if details.get('phone_last4') else 'Not recorded',
        'buyer': address.get('name') or 'Not recorded', 'contact': address.get('phone') or 'Not recorded',
        'address': ', '.join(str(address[k]) for k in ('address', 'area') if address.get(k)) or 'Not recorded',
        'scope': 'This receipt covers your products only.' if role == 'seller' else '',
        'sellers': [{'name': g['seller_name'], 'status': receipt_status(g['status']),
                     'items': [{'name': i['product']['name'], 'quantity': i['quantity'], 'unitPrice': amount(i['unit_price']), 'total': amount(i['subtotal'])} for i in g['items']],
                     'summary': summary([g])} for g in groups],
        'summary': summary(groups),
        'totalLabel': 'Seller transaction total' if role == 'seller' else 'Recorded payment total',
        'total': amount(total),
    }
    return {'filename': f"receipt-{order['id']}-{role}.html", 'html': render_receipt(document), 'lines': lines, 'document': document, 'total': format(total, '.2f'), 'currency': 'SLE'}
