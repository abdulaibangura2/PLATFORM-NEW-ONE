"""Durable collection and seller disbursement, independent of browser redirects."""
import json
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import Field
from psycopg.types.json import Jsonb

from .auth import principal, seller, admin
from .commerce import find_order, order_view
from .db import connection
from .events import event
from .models import Input
from .monime import Monime, cents, checkout_url, normalize_phone, price_payment, public_breakdown, verify_webhook

router = APIRouter()


class CheckoutInput(Input):
    expected_total: Decimal = Field(gt=0, max_digits=20, decimal_places=2)


class PayoutSetting(Input):
    provider_id: Literal['m17', 'm18']


class AdminWithdrawal(Input):
    provider_id: Literal['m17', 'm18']
    phone: str
    amount: Decimal = Field(gt=0, max_digits=20, decimal_places=2)


@router.get('/seller/payout-settings')
def payout_settings(user=Depends(seller), conn=Depends(connection, scope='function')):
    row = conn.execute('SELECT provider_id FROM marketplace.seller_payout_settings WHERE seller_id=%s', (user['user_id'],)).fetchone()
    return {'phone': user['phone'], 'provider_id': row['provider_id'] if row else None}


@router.post('/seller/payout-settings')
def set_payout_settings(values: PayoutSetting, user=Depends(seller), conn=Depends(connection, scope='function')):
    normalize_phone(user['phone'])
    conn.execute('''INSERT INTO marketplace.seller_payout_settings(seller_id,provider_id) VALUES(%s,%s)
        ON CONFLICT(seller_id) DO UPDATE SET provider_id=EXCLUDED.provider_id,updated_at=now()''',
        (user['user_id'], values.provider_id))
    return {'phone': user['phone'], 'provider_id': values.provider_id}


def current_checkout(conn, order_id):
    return conn.execute('''SELECT * FROM marketplace.monime_checkouts WHERE order_id=%s
        ORDER BY created_at DESC,id DESC LIMIT 1''', (order_id,)).fetchone()


def prepare(conn, order, settings):
    if order['payment_status'] != 'unpaid' or order['status'] != 'pending_payment':
        raise HTTPException(409, 'This order is not available for payment.')
    groups = conn.execute('''SELECT os.*,p.phone,ps.provider_id AS configured_provider_id FROM marketplace.order_sellers os
        JOIN marketplace.profiles p ON p.user_id=os.seller_id
        LEFT JOIN marketplace.seller_payout_settings ps ON ps.seller_id=os.seller_id
        WHERE os.order_id=%s AND os.status!='cancelled' ORDER BY os.seller_id''', (order['id'],)).fetchall()
    if not groups:
        raise HTTPException(409, 'This order has no payable items.')
    breakdown = price_payment(groups, settings)
    for group, allocation in zip(groups, breakdown['allocations']):
        try:
            phone = normalize_phone(group['phone']) if group['configured_provider_id'] else None
        except HTTPException:
            phone = None
        if phone and group['configured_provider_id'] in ('m17', 'm18'):
            allocation['destination'] = {'type': 'momo', 'providerId': group['configured_provider_id'], 'phoneNumber': phone}
            allocation['held_by_admin'] = False
        else:
            # Collection remains in the platform account until the seller completes payout setup.
            allocation['destination'] = None
            allocation['held_by_admin'] = True
    return breakdown


@router.get('/orders/{order_id}/payment-quote')
def payment_quote(order_id: UUID, request: Request, user=Depends(principal), conn=Depends(connection, scope='function')):
    order = find_order(conn, order_id, user, 'customer', True)
    current = current_checkout(conn, order_id)
    if current and current['status'] not in ('expired', 'cancelled'):
        return public_breakdown(current['breakdown'])
    return public_breakdown(prepare(conn, order, request.app.state.settings))


def payload_for(order_id, breakdown, settings):
    # Aggregate items to stay below Monime's 16-line limit even for large carts.
    lines = [('Products and delivery', 'order_amount'), ('Platform service fee', 'platform_fee'),
             ('Seller transfer fees', 'payout_fee'), ('Payment processing fee', 'collection_fee')]
    payload = {'name': 'Order ' + str(order_id), 'reference': str(order_id),
               'metadata': {'order_id': str(order_id)},
               'lineItems': [{'type': 'custom', 'name': label, 'quantity': 1,
                              'price': {'currency': 'SLE', 'value': cents(breakdown[key])}}
                             for label, key in lines if cents(breakdown[key]) > 0],
               'paymentOptions': {'card': {'disable': True}, 'bank': {'disable': True},
                                  'wallet': {'disable': True}, 'momo': {'enabledProviders': ['m17', 'm18']}}}
    if settings.monime_financial_account_id:
        payload['financialAccountId'] = settings.monime_financial_account_id
    if settings.monime_return_url:
        payload['successUrl'] = settings.monime_return_url
        payload['cancelUrl'] = settings.monime_return_url
    return payload


@router.post('/orders/{order_id}/checkout')
def start_checkout(order_id: UUID, values: CheckoutInput, request: Request, user=Depends(principal), conn=Depends(connection, scope='function')):
    settings = request.app.state.settings
    order = find_order(conn, order_id, user, 'customer', True)
    if order['payment_status'] == 'paid':
        raise HTTPException(409, 'This order has already been paid.')
    current = current_checkout(conn, order_id)
    if not current or current['status'] in ('expired', 'cancelled'):
        breakdown = prepare(conn, order, settings)
        if Decimal(breakdown['total']) != values.expected_total:
            raise HTTPException(409, 'Payment fees changed. Review the updated total.')
        cid = uuid4()
        current = conn.execute('''INSERT INTO marketplace.monime_checkouts(id,order_id,space_id,request,breakdown)
            VALUES(%s,%s,%s,%s,%s) RETURNING *''',
            (cid, order_id, settings.monime_space_id, Jsonb(payload_for(order_id, breakdown, settings)), Jsonb(breakdown))).fetchone()
        # Persist exact request and destinations before the first external side effect.
        conn.commit()
    elif Decimal(current['breakdown']['total']) != values.expected_total:
        raise HTTPException(409, 'Review the saved payment total before continuing.')
    sync_checkout(conn, current['id'], settings)
    conn.commit()
    current = current_checkout(conn, order_id)
    if current['status'] not in ('pending', 'completed'):
        raise HTTPException(409, 'Checkout is closed or needs review. Refresh payment details before retrying.')
    return {'checkout_id': str(current['id']), 'status': current['status'],
            'redirect_url': current['redirect_url'], **public_breakdown(current['breakdown'])}


@router.post('/orders/{order_id}/payment-code')
def create_payment_code(order_id: UUID, values: CheckoutInput, request: Request, user=Depends(principal), conn=Depends(connection, scope='function')):
    """Create a one-time Monime code for buyers who pay from their mobile wallet."""
    settings = request.app.state.settings
    order = find_order(conn, order_id, user, 'customer', True)
    if order['payment_status'] == 'paid':
        raise HTTPException(409, 'This order has already been paid.')
    current = current_checkout(conn, order_id)
    breakdown = public_breakdown(current['breakdown']) if current and current['status'] not in ('expired', 'cancelled') else prepare(conn, order, settings)
    if Decimal(breakdown['total']) != values.expected_total:
        raise HTTPException(409, 'Payment fees changed. Review the updated total.')
    payload = {'mode': 'one_time', 'name': 'Order ' + str(order_id), 'amount': {'currency': 'SLE', 'value': cents(breakdown['total'])},
               'reference': str(order_id), 'authorizedProviders': ['m17', 'm18'], 'metadata': {'order_id': str(order_id)}}
    if settings.monime_financial_account_id:
        payload['financialAccountId'] = settings.monime_financial_account_id
    remote = Monime(settings).call('POST', 'payment-codes', payload, order_id)
    code = remote.get('ussdCode') or remote.get('code') or remote.get('id')
    if not code:
        raise HTTPException(502, 'Monime did not return a payment code.')
    if current:
        conn.execute('UPDATE marketplace.monime_checkouts SET payment_code_id=%s,payment_code=%s,updated_at=now() WHERE id=%s', (remote.get('id'), code, current['id']))
    conn.commit()
    return {'payment_code': code, 'payment_code_id': remote.get('id'), 'expires_at': remote.get('expireTime'), 'amount': breakdown['total']}


def session_matches(row, remote):
    expected = row['request']
    if remote.get('reference') is not None and remote.get('reference') != str(row['order_id']):
        return False
    metadata = remote.get('metadata')
    if metadata is not None and metadata.get('order_id') != str(row['order_id']):
        return False
    account = expected.get('financialAccountId')
    if account and remote.get('financialAccountId') and remote.get('financialAccountId') != account:
        return False
    # Checkout retrieval intentionally omits line items in some API releases;
    # reference and amount are then reconciled from the persisted request.
    remote_items = remote.get('lineItems')
    # Monime returns line items as {data: [...]} on checkout-session creation
    # and as a flat array on some retrieval API versions.
    if isinstance(remote_items, dict):
        remote_items = remote_items.get('data')
    if remote_items is None:
        return True
    return len(remote_items) == len(expected['lineItems']) and all(
        a.get('price') == b['price'] and a.get('quantity', 1) == b.get('quantity', 1)
        for a, b in zip(remote_items, expected['lineItems']))


def sync_checkout(conn, cid, settings):
    # The order lock is shared with cancellation and checkout creation.
    lookup = conn.execute('SELECT order_id FROM marketplace.monime_checkouts WHERE id=%s', (cid,)).fetchone()
    order = conn.execute('SELECT * FROM marketplace.orders WHERE id=%s FOR UPDATE', (lookup['order_id'],)).fetchone()
    row = conn.execute('SELECT * FROM marketplace.monime_checkouts WHERE id=%s FOR UPDATE', (cid,)).fetchone()
    if row['status'] in ('completed', 'cancelled', 'expired'):
        return
    if row['space_id'] != settings.monime_space_id:
        raise HTTPException(503, 'Payment account changed; administrator reconciliation required.')
    api = Monime(settings)
    remote = api.call('GET', 'checkout-sessions/' + row['session_id']) if row['session_id'] else api.call('POST', 'checkout-sessions', row['request'], row['id'])
    if not remote.get('id') or not session_matches(row, remote):
        conn.execute("UPDATE marketplace.monime_checkouts SET status='review' WHERE id=%s", (cid,))
        return
    status = remote.get('status')
    if status not in ('pending', 'completed', 'expired', 'cancelled'):
        raise HTTPException(502, 'Unrecognized Monime payment status.')
    url = checkout_url(remote.get('redirectUrl'))
    conn.execute('''UPDATE marketplace.monime_checkouts SET session_id=%s,redirect_url=%s,status=%s,
        updated_at=now(),next_check_at=now()+interval '30 seconds' WHERE id=%s''', (remote['id'], url, status, cid))
    if status != 'completed':
        return
    if order['payment_status'] != 'unpaid' or order['status'] != 'pending_payment':
        conn.execute("UPDATE marketplace.monime_checkouts SET status='review' WHERE id=%s", (cid,))
        return
    details = {'mode': 'monime', 'provider': 'monime', 'checkout_session_id': remote['id'],
               **public_breakdown(row['breakdown'])}
    conn.execute("""UPDATE marketplace.orders SET payment_status='paid',status='processing',payment_details=%s,
        paid_at=now(),updated_at=now() WHERE id=%s""", (Jsonb(details), order['id']))
    for allocation in row['breakdown']['allocations']:
        conn.execute("""UPDATE marketplace.order_sellers SET status='processing',buyer_funded_fees=true,
            commission=%s,seller_earnings=subtotal WHERE order_id=%s AND seller_id=%s""",
            (allocation['platform_fee'], order['id'], allocation['seller_id']))
        pid = uuid4()
        payload = {'amount': {'currency': 'SLE', 'value': cents(allocation['amount'])},
                   'metadata': {'order_id': str(order['id']), 'allocation_id': str(pid)}}
        held = allocation.get('held_by_admin') or not allocation.get('destination')
        if not held:
            payload['destination'] = allocation['destination']
        account = row['request'].get('financialAccountId')
        if account:
            payload['source'] = {'financialAccountId': account}
        conn.execute('''INSERT INTO marketplace.monime_payouts(id,checkout_id,order_id,seller_id,request,amount,status)
            VALUES(%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(checkout_id,seller_id) DO NOTHING''',
            (pid, cid, order['id'], allocation['seller_id'], Jsonb(payload), allocation['amount'], 'held' if held else 'queued'))
        event(conn, order['customer_id'], 'new_paid_order', order['id'], allocation['seller_id'], {'order_id': str(order['id'])})
    event(conn, order['customer_id'], 'order_payment_confirmed', order['id'], order['customer_id'], {'order_id': str(order['id'])})


def sync_payout(conn, pid, settings):
    row = conn.execute('SELECT * FROM marketplace.monime_payouts WHERE id=%s FOR UPDATE', (pid,)).fetchone()
    if row['status'] in ('completed', 'failed', 'review', 'held'):
        return
    checkout = conn.execute('SELECT * FROM marketplace.monime_checkouts WHERE id=%s', (row['checkout_id'],)).fetchone()
    if checkout['status'] != 'completed' or checkout['space_id'] != settings.monime_space_id:
        raise HTTPException(409, 'Payout requires verified payment in the same Monime account.')
    api = Monime(settings)
    remote = api.call('GET', 'payouts/' + row['payout_id']) if row['payout_id'] else api.call('POST', 'payouts', row['request'], row['id'])
    wanted = row['request']
    valid = (remote.get('id') and remote.get('amount') == wanted['amount'] and
             all(remote.get('destination', {}).get(k) == v for k, v in wanted['destination'].items()) and
             remote.get('metadata', {}).get('allocation_id') == str(pid))
    status = remote.get('status') if valid else 'review'
    if status not in ('pending', 'processing', 'completed', 'failed', 'review'):
        status = 'review'
    fees = sum((Decimal(f['amount']['value'])/100 for f in remote.get('fees') or [] if f.get('amount', {}).get('currency') == 'SLE'), Decimal(0))
    conn.execute('''UPDATE marketplace.monime_payouts SET status=%s,payout_id=%s,failure_code=%s,actual_fee=%s,
        updated_at=now(),next_check_at=now()+interval '30 seconds' WHERE id=%s''',
        (status, remote.get('id'), (remote.get('failureDetail') or {}).get('code'), fees, pid))


def sync_admin_wallet_withdrawal(conn, wid, settings):
    row = conn.execute('SELECT * FROM marketplace.admin_wallet_withdrawals WHERE id=%s FOR UPDATE', (wid,)).fetchone()
    if not row or row['status'] in ('completed', 'failed', 'review') or not row['monime_payout_id']:
        return
    remote = Monime(settings).call('GET', 'payouts/' + row['monime_payout_id'])
    destination = remote.get('destination') or {}
    valid = (remote.get('id') == row['monime_payout_id'] and
             remote.get('amount') == {'currency': 'SLE', 'value': cents(row['amount'])} and
             destination.get('providerId') == row['provider_id'] and
             destination.get('phoneNumber') == row['phone'])
    status = remote.get('status') if valid else 'review'
    if status not in ('pending', 'processing', 'completed', 'failed', 'review'):
        status = 'review'
    fees = sum((Decimal(f['amount']['value']) / 100 for f in remote.get('fees') or []
                if f.get('amount', {}).get('currency') == 'SLE'), Decimal(0))
    conn.execute('''UPDATE marketplace.admin_wallet_withdrawals
        SET status=%s, actual_fee=%s, failure_code=%s, updated_at=now(),
            next_check_at=now()+interval '30 seconds' WHERE id=%s''',
        (status, fees, (remote.get('failureDetail') or {}).get('code'), wid))


@router.get('/orders/{order_id}/payment')
def payment_status(order_id: UUID, user=Depends(principal), conn=Depends(connection, scope='function')):
    order = find_order(conn, order_id, user, 'customer')
    current = current_checkout(conn, order_id)
    payouts = conn.execute('SELECT seller_id,amount,status,failure_code,actual_fee FROM marketplace.monime_payouts WHERE order_id=%s ORDER BY created_at,seller_id', (order_id,)).fetchall()
    records = []
    if current:
        public = public_breakdown(current['breakdown'])
        records.append({'type': 'buyer_collection', 'status': current['status'], 'amount': public['total']})
        records.append({'type': 'platform_fee', 'status': 'retained', 'amount': public['platform_fee']})
        records.append({'type': 'delivery_admin', 'status': 'retained', 'amount': str(Decimal(public['order_amount']) - sum((Decimal(a['amount']) for a in current['breakdown'].get('allocations', [])), Decimal(0)))})
        records.extend({'type': 'seller_payout', 'seller_id': p['seller_id'], 'status': p['status'], 'amount': str(p['amount']), 'failure_code': p['failure_code']} for p in payouts)
    return {'order': order_view(conn, order, 'customer'),
            'checkout_status': current['status'] if current else None,
            'breakdown': public_breakdown(current['breakdown']) if current else None,
            'payment_code': current['payment_code'] if current else None,
            'records': records}


@router.post('/orders/{order_id}/payment/refresh')
def refresh_payment(order_id: UUID, request: Request, user=Depends(principal), conn=Depends(connection, scope='function')):
    find_order(conn, order_id, user, 'customer', True)
    row = current_checkout(conn, order_id)
    if row:
        sync_checkout(conn, row['id'], request.app.state.settings)
    return payment_status(order_id, user, conn)


@router.get('/admin/payments')
def admin_payments(user=Depends(admin), conn=Depends(connection, scope='function'), limit: int=Query(50, ge=1, le=200), offset: int=Query(0, ge=0)):
    rows = conn.execute('''SELECT c.id,c.order_id,c.session_id,c.status,c.breakdown,c.created_at,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'seller_id',p.seller_id,'amount',p.amount,
        'status',p.status,'payout_id',p.payout_id,'failure_code',p.failure_code,'actual_fee',p.actual_fee))
        FROM marketplace.monime_payouts p WHERE p.checkout_id=c.id),'[]'::jsonb) AS payouts
        FROM marketplace.monime_checkouts c ORDER BY c.created_at DESC LIMIT %s OFFSET %s''', (limit, offset)).fetchall()
    for row in rows:
        row['breakdown'] = public_breakdown(row['breakdown'])
    return {'items': rows}


def admin_wallet_summary(conn):
    credit = conn.execute("""SELECT COALESCE(sum(os.commission),0) AS commission,
        COALESCE(sum(o.delivery_fee-o.delivery_discount),0) AS delivery
        FROM marketplace.order_sellers os JOIN marketplace.orders o ON o.id=os.order_id
        WHERE o.payment_status='paid' AND o.status!='cancelled' AND os.status!='cancelled'""").fetchone()
    withdrawals = conn.execute("""SELECT
        COALESCE(sum(amount) FILTER(WHERE status='completed'),0) AS withdrawn,
        COALESCE(sum(amount) FILTER(WHERE status IN ('pending','processing','completed','review')),0) AS reserved
        FROM marketplace.admin_wallet_withdrawals""").fetchone()
    commission = Decimal(str(credit['commission']))
    delivery = Decimal(str(credit['delivery']))
    withdrawn = Decimal(str(withdrawals['withdrawn']))
    reserved = Decimal(str(withdrawals['reserved']))
    gross_total = commission + delivery
    available = max(gross_total - reserved, Decimal(0))
    if gross_total:
        available_commission = (commission * available / gross_total).quantize(Decimal('0.01'))
        available_delivery = available - available_commission
    else:
        available_commission = available_delivery = Decimal(0)
    return {'platform_commission': str(available_commission), 'delivery_fees': str(available_delivery),
            'gross_platform_commission': str(commission), 'gross_delivery_fees': str(delivery),
            'total_revenue': str(gross_total), 'withdrawn': str(withdrawn),
            'reserved': str(reserved), 'available': str(available)}


@router.get('/admin/wallet')
def admin_wallet(user=Depends(admin), conn=Depends(connection, scope='function')):
    rows = conn.execute('''SELECT id,provider_id,phone,amount,status,monime_payout_id,reference,failure_code,actual_fee,created_at
        FROM marketplace.admin_wallet_withdrawals WHERE status!='cancelled'
        ORDER BY created_at DESC LIMIT 100''').fetchall()
    return {'summary': admin_wallet_summary(conn), 'withdrawals': rows}


@router.post('/admin/wallet/withdraw')
def admin_wallet_withdraw(values: AdminWithdrawal, request: Request, user=Depends(admin), conn=Depends(connection, scope='function')):
    if not request.app.state.settings.monime_financial_account_id:
        raise HTTPException(503, 'Withdrawals are temporarily unavailable because the Monime source account is not configured.')
    phone = normalize_phone(values.phone)
    summary = admin_wallet_summary(conn)
    if values.amount > Decimal(summary['available']):
        raise HTTPException(409, 'Withdrawal amount exceeds the available platform wallet balance.')
    wid = uuid4()
    reference = 'WTH-' + str(wid).split('-')[0].upper()
    conn.execute('''INSERT INTO marketplace.admin_wallet_withdrawals(id,provider_id,phone,amount,status,reference,next_check_at)
        VALUES(%s,%s,%s,%s,'processing',%s,now()+interval '30 seconds')''', (wid, values.provider_id, phone, values.amount, reference))
    conn.commit()
    payload = {'amount': {'currency': 'SLE', 'value': cents(values.amount)},
               'destination': {'type': 'momo', 'providerId': values.provider_id, 'phoneNumber': phone},
               'metadata': {'wallet_withdrawal_id': str(wid), 'reference': reference}}
    if request.app.state.settings.monime_financial_account_id:
        payload['source'] = {'financialAccountId': request.app.state.settings.monime_financial_account_id}
    try:
        remote = Monime(request.app.state.settings).call('POST', 'payouts', payload, wid)
        remote_destination = remote.get('destination') or {}
        # Monime may omit destination details in the create response and return
        # them only when the payout is retrieved. Do not turn a valid payout into
        # `review` merely because those optional fields are absent.
        destination_matches = not remote_destination or all(
            remote_destination.get(key) in (None, value)
            for key, value in payload['destination'].items()
        )
        valid = remote.get('id') and remote.get('amount') == payload['amount'] and destination_matches
        status = remote.get('status') if valid else 'review'
        if status not in ('pending', 'processing', 'completed', 'failed', 'review'):
            status = 'review'
        fees = sum((Decimal(f['amount']['value'])/100 for f in remote.get('fees') or [] if f.get('amount', {}).get('currency') == 'SLE'), Decimal(0))
        conn.execute('''UPDATE marketplace.admin_wallet_withdrawals SET status=%s,monime_payout_id=%s,actual_fee=%s,
            failure_code=%s,updated_at=now() WHERE id=%s''', (status, remote.get('id'), fees, (remote.get('failureDetail') or {}).get('code'), wid))
        conn.commit()
    except HTTPException:
        conn.execute("UPDATE marketplace.admin_wallet_withdrawals SET status='review',failure_code='monime_request_failed',updated_at=now() WHERE id=%s", (wid,))
        conn.commit()
        raise
    return {'withdrawal_id': str(wid), 'reference': reference, 'status': status, 'phone': phone, 'amount': str(values.amount), 'summary': admin_wallet_summary(conn)}


@router.post('/admin/payments/{checkout_id}/refresh')
def admin_refresh(checkout_id: UUID, request: Request, user=Depends(admin), conn=Depends(connection, scope='function')):
    if not conn.execute('SELECT 1 FROM marketplace.monime_checkouts WHERE id=%s', (checkout_id,)).fetchone():
        raise HTTPException(404, 'Payment not found.')
    sync_checkout(conn, checkout_id, request.app.state.settings)
    conn.commit()
    for row in conn.execute('SELECT id FROM marketplace.monime_payouts WHERE checkout_id=%s', (checkout_id,)).fetchall():
        sync_payout(conn, row['id'], request.app.state.settings)
        conn.commit()
    return {'ok': True}


@router.post('/webhooks/monime')
async def webhook(request: Request, conn=Depends(connection, scope='function')):
    body = await request.body()
    if len(body) > 262144:
        raise HTTPException(413, 'Webhook too large.')
    verify_webhook(body, request.headers.get('monime-signature', ''), request.app.state.settings.monime_webhook_secret.get_secret_value())
    try:
        data = json.loads(body)
        eid = data['event']['id']
        obj = data['object']
        if not isinstance(eid, str) or len(eid) > 200 or not isinstance(obj.get('id'), str):
            raise ValueError('Invalid event')
    except (ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(400, 'Invalid webhook payload.') from None
    inserted = conn.execute('INSERT INTO marketplace.monime_webhook_events(id) VALUES(%s) ON CONFLICT DO NOTHING RETURNING id', (eid,)).fetchone()
    if inserted:
        # Signed events only wake reconciliation. Provider GET remains authoritative.
        if obj.get('type') == 'checkout_session':
            conn.execute('UPDATE marketplace.monime_checkouts SET next_check_at=now() WHERE session_id=%s', (obj['id'],))
        elif obj.get('type') == 'payout':
            conn.execute('UPDATE marketplace.monime_payouts SET next_check_at=now() WHERE payout_id=%s', (obj['id'],))
            conn.execute('UPDATE marketplace.admin_wallet_withdrawals SET next_check_at=now() WHERE monime_payout_id=%s', (obj['id'],))
    return {'received': True}


def reconcile(pool, settings):
    if not settings.monime_access_token.get_secret_value():
        return
    # Each unit commits separately. A failed seller payout never rolls back another.
    with pool.connection() as conn:
        checkouts = conn.execute("SELECT id FROM marketplace.monime_checkouts WHERE status IN ('creating','pending') AND next_check_at<=now() ORDER BY next_check_at LIMIT 20").fetchall()
    for row in checkouts:
        try:
            with pool.connection() as conn:
                sync_checkout(conn, row['id'], settings)
        except HTTPException:
            with pool.connection() as conn:
                conn.execute("UPDATE marketplace.monime_checkouts SET next_check_at=now()+interval '60 seconds' WHERE id=%s", (row['id'],))
    with pool.connection() as conn:
        payouts = conn.execute("SELECT id FROM marketplace.monime_payouts WHERE status IN ('queued','pending','processing') AND next_check_at<=now() ORDER BY next_check_at LIMIT 20").fetchall()
    for row in payouts:
        try:
            with pool.connection() as conn:
                sync_payout(conn, row['id'], settings)
        except HTTPException:
            with pool.connection() as conn:
                conn.execute("UPDATE marketplace.monime_payouts SET next_check_at=now()+interval '60 seconds' WHERE id=%s", (row['id'],))
    with pool.connection() as conn:
        withdrawals = conn.execute("""SELECT id FROM marketplace.admin_wallet_withdrawals
            WHERE status IN ('pending','processing') AND monime_payout_id IS NOT NULL
              AND next_check_at<=now() ORDER BY next_check_at LIMIT 20""").fetchall()
    for row in withdrawals:
        try:
            with pool.connection() as conn:
                sync_admin_wallet_withdrawal(conn, row['id'], settings)
        except HTTPException:
            with pool.connection() as conn:
                conn.execute("UPDATE marketplace.admin_wallet_withdrawals SET next_check_at=now()+interval '60 seconds' WHERE id=%s", (row['id'],))
