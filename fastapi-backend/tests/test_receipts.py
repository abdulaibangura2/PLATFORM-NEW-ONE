from decimal import Decimal
from uuid import uuid4
import pytest
from pydantic import ValidationError
from app.commerce import SimulationPayment
from app.receipts import receipt_document
from test_products import live_products
from test_commerce import ADDRESS, POLICY


def test_receipt_escaping_totals_and_roles():
    group = dict(seller_name='<script>seller</script>',status='processing',subtotal='10.01',delivery_fee='3.25',delivery_discount='1.00',commission='0.50',seller_earnings='9.51',items=[dict(product={'name':'<img src=x>'},quantity=1,unit_price='10.01',subtotal='10.01')])
    order = dict(id=str(uuid4()),created_at='2026-12-04',paid_at=None,payment_status='paid',status='processing',address={'name':'A & B'},sellers=[group,{**group,'status':'cancelled','subtotal':'999'}])
    buyer = receipt_document(order,'customer')
    assert buyer['total'] == '12.26'
    assert '<script>' not in buyer['html'] and '<img src=x>' not in buyer['html']
    assert '&lt;script&gt;' in buyer['html'] and 'A &amp; B' in buyer['html']
    assert 'Platform commission' not in buyer['html']
    admin = receipt_document(order, 'admin')
    assert {'label': 'Platform commission (5%)', 'value': 'SLE 0.50'} in admin['document']['summary']
    assert 'Platform commission (5%)</span><strong>SLE 0.50' in admin['html']
    assert 'your products only' in receipt_document(order,'seller')['html']
    assert 'Not recorded' in buyer['html']
    assert buyer['document']['address'] == 'Not recorded'
    assert len(buyer['document']['sellers']) == 1
    assert all(row['label'] not in ('Platform commission (5%)', 'Seller earnings') for row in buyer['document']['summary'])


def test_receipt_layout_uses_snapshot_values_and_exact_aggregate_totals():
    group = dict(seller_name='Seller A', status='shipped', subtotal='10.01', delivery_fee='3.25', delivery_discount='1.00', commission='0.50', seller_earnings='9.51', items=[dict(product={'name':'Original product'}, quantity=1, unit_price='10.01', subtotal='10.01')])
    second = {**group, 'seller_name':'Seller B', 'subtotal':'20.00', 'commission':'1.00', 'seller_earnings':'19.00', 'items':[dict(product={'name':'Second product'}, quantity=2, unit_price='10.00', subtotal='20.00')]}
    order = dict(id=str(uuid4()), created_at='2026-12-04T12:00:00+00:00', paid_at='2026-12-04T14:03:20+02:00', payment_status='paid', status='shipped', payment_details={'provider':'afri','phone_last4':'1234'}, address={'name':'Buyer <name>', 'phone':'+23276000000','address':'10 Main Street','area':'Bo'}, sellers=[group, second])
    receipt = receipt_document(order, 'admin')
    data = receipt['document']
    assert data['reference'] == order['id']
    assert data['recorded'] == '04 Dec 2026, 12:03:20 UTC'
    assert data['provider'] == 'Afrimoney' and data['paymentPhone'] == 'Ending 1234'
    assert data['orderStatus'] == 'Shipped'
    assert data['total'] == 'SLE 34.51'
    assert {'label':'Seller earnings','value':'SLE 28.51'} in data['summary']
    assert data['sellers'][1]['items'][0] == {'name':'Second product','quantity':2,'unitPrice':'SLE 10.00','total':'SLE 20.00'}
    assert receipt['html'].count('<table>') == 2
    assert 'Buyer &lt;name&gt;' in receipt['html']
    assert '<script' not in receipt['html'] and '<img' not in receipt['html']
    empty = receipt_document({**order, 'sellers':[{**group, 'status':'cancelled'}]}, 'seller')
    assert empty['total'] == '0.00' and empty['document']['sellers'] == []
    assert 'No active items.' in empty['html']


def test_payment_input_never_accepts_pin():
    with pytest.raises(ValidationError):
        SimulationPayment(provider='orange',phone='+23276000000',pin='1234')
    with pytest.raises(ValidationError):
        SimulationPayment(provider='unknown')


def test_receipt_authorization_payment_metadata_and_idempotency(live_products):
    client,conn,auth,users,_ = live_products
    assert client.post('/admin/delivery-policy',headers=auth['admin'],json=POLICY).status_code == 200
    pid=uuid4()
    conn.execute("""INSERT INTO marketplace.products(id,seller_id,name,description,category,price,original_price,stock,delivery_fee,condition,images,location)
        VALUES(%s,%s,'Receipt product','Description','Electronics',10.01,10.01,5,3.25,'New','[]'::jsonb,'Test')""",(pid,users[0]['user_id']))
    assert client.post('/cart/items',headers=auth['pending'],json={'product_id':str(pid),'quantity':1}).status_code == 200
    quote=client.post('/delivery/quote',headers=auth['pending'],json={**ADDRESS,'product_id':str(pid)})
    assert quote.status_code == 200, quote.text
    placed=client.post('/orders',headers=auth['pending'],json={'quote_id':quote.json()['quote_id'],'idempotency_key':str(uuid4())})
    assert placed.status_code == 201, placed.text
    oid=placed.json()['id']
    assert client.get(f'/orders/{oid}/receipt',headers=auth['pending']).status_code == 409
    payload={'provider':'orange','phone':'+23276000000'}
    paid=client.post(f'/orders/{oid}/simulate-payment',headers=auth['pending'],json=payload)
    assert paid.status_code == 200, paid.text
    assert paid.json()['payment_details'] == {'mode':'simulation','provider':'orange','phone_last4':'0000'}
    retry=client.post(f'/orders/{oid}/simulate-payment',headers=auth['pending'],json={'provider':'afri','phone':'+23277001122'})
    assert retry.json()['paid_at'] == paid.json()['paid_at']
    assert retry.json()['payment_details'] == paid.json()['payment_details']
    buyer=client.get(f'/orders/{oid}/receipt',headers=auth['pending'])
    assert buyer.status_code == 200
    assert buyer.json()['total'] == paid.json()['active_total']
    assert 'OrangeMoney' in buyer.json()['html']
    assert client.get(f'/seller/orders/{oid}/receipt',headers=auth['seller']).status_code == 200
    assert client.get(f'/admin/orders/{oid}/receipt',headers=auth['admin']).status_code == 200
    assert client.get(f'/orders/{oid}/receipt',headers=auth['other']).status_code == 404
    assert client.get(f'/seller/orders/{oid}/receipt',headers=auth['other']).status_code == 404
    assert client.get(f'/admin/orders/{oid}/receipt',headers=auth['pending']).status_code == 403


@pytest.mark.parametrize('cancel_second', [False, True])
def test_receipt_multi_seller_scope_and_cancelled_totals(live_products, cancel_second):
    client, conn, auth, users, _ = live_products
    client.post('/admin/delivery-policy', headers=auth['admin'], json=POLICY)
    conn.execute('DELETE FROM marketplace.cart_items WHERE customer_id=%s', (users[2]['user_id'],))
    for index in range(2):
        pid = uuid4()
        conn.execute("""INSERT INTO marketplace.products(id,seller_id,name,description,category,price,original_price,stock,delivery_fee,condition,images,location)
            VALUES(%s,%s,%s,'Description','Electronics',10.01,10.01,5,3.25,'New','[]'::jsonb,'Test')""",
            (pid, users[index]['user_id'], f'Seller {index} private product'))
        assert client.post('/cart/items', headers=auth['pending'], json={'product_id':str(pid),'quantity':1}).status_code == 200
    quote = client.post('/delivery/quote', headers=auth['pending'], json=ADDRESS)
    assert quote.status_code == 200, quote.text
    placed = client.post('/orders', headers=auth['pending'], json={'quote_id':quote.json()['quote_id'],'idempotency_key':str(uuid4())})
    assert placed.status_code == 201, placed.text
    oid = placed.json()['id']
    if cancel_second:
        response = client.patch(f'/seller/orders/{oid}/status', headers=auth['other'], json={'status':'cancelled'})
        assert response.status_code == 200, response.text
    paid = client.post(f'/orders/{oid}/simulate-payment', headers=auth['pending'], json={'provider':'afri'})
    assert paid.status_code == 200, paid.text
    buyer = client.get(f'/orders/{oid}/receipt', headers=auth['pending']).json()
    own = client.get(f'/seller/orders/{oid}/receipt', headers=auth['seller']).json()
    assert buyer['total'] == paid.json()['active_total']
    assert 'Seller 0 private product' in own['html']
    assert 'Seller 1 private product' not in own['html']
    assert ('Seller 1 private product' in buyer['html']) is not cancel_second
    assert Decimal(own['total']) == Decimal(buyer['total']) / (1 if cancel_second else 2)
    for prefix in ('', '/seller', '/admin'):
        assert client.get(f'{prefix}/orders/{oid}/receipt').status_code == 401
