"""Commerce tests use explicit SYNTHETIC rates in rollback-only transactions.
No production delivery rate is seeded and no provider identities are created.
"""
from decimal import Decimal
from uuid import uuid4

import pytest
from app.commerce import Address, CartAdd, CartQuantity, DeliveryPolicy, allocate
from test_products import live_products  # existing real Neon rollback fixture


ADDRESS={'name':'Test Customer','address':'10 Test Street','area':'test central','phone':'+23276000000'}
POLICY={'active':True,'charge_basis':'seller','product_fee_mode':'replace','discount_percent':'20.00',
 'discount_min_quantity':2,'combine_sellers':True,'eligible_categories':[],
 'zones':[{'name':'SYNTHETIC test zone','areas':['test central','test east'],'fee':'11.50','discount_eligible':True}]}


@pytest.mark.parametrize('quantity',[0,-1,1.5,True,10001,'2'])
def test_invalid_cart_add(quantity):
    with pytest.raises(ValueError):
        CartAdd(product_id=uuid4(),quantity=quantity)


@pytest.mark.parametrize('quantity',[-1,1.5,True,10001])
def test_invalid_cart_quantity(quantity):
    with pytest.raises(ValueError):
        CartQuantity(quantity=quantity)


def test_policy_and_allocation():
    assert sum(allocate(Decimal('0.01'),{'a':Decimal(1),'b':Decimal(1)}).values())==Decimal('.01')
    assert allocate(Decimal('.01'),{'a':Decimal(1),'b':Decimal(1)})['a']==Decimal('.01')
    with pytest.raises(ValueError):
        DeliveryPolicy(**{**POLICY,'discount_min_quantity':1})
    with pytest.raises(ValueError):
        DeliveryPolicy(**{**POLICY,'zones':POLICY['zones']*2})


@pytest.fixture
def commerce(live_products):
    client,conn,auth,users,calls=live_products
    # Existing carts/orders are never cleared: only generated product IDs are used.
    ids=[]
    for user,price in zip(users,('10.01','7.75')):
        pid=uuid4();ids.append(str(pid))
        conn.execute('''INSERT INTO marketplace.products(id,seller_id,name,description,category,price,original_price,stock,delivery_fee,condition,images,location)
          VALUES(%s,%s,'Synthetic commerce test','Description','Electronics',%s,%s,5,3.25,'New','[]'::jsonb,'Test location')''',(pid,user['user_id'],price,price))
    # For isolation, tests select buyers without preexisting carts (or skip).
    for role in ('pending','admin'):
        uid=users[2 if role=='pending' else 3]['user_id']
        if conn.execute('SELECT 1 FROM marketplace.cart_items WHERE customer_id=%s',(uid,)).fetchone():
            pytest.skip('Need existing test buyers without carts; their data will not be cleared')
    assert client.post('/admin/delivery-policy',headers=auth['admin'],json=POLICY).status_code==200
    yield client,conn,auth,users,ids


def add(client,auth,pid,qty=1,role='pending'):
    return client.post('/cart/items',headers=auth[role],json={'product_id':pid,'quantity':qty})


def get_quote(client,auth,role='pending'):
    response=client.post('/delivery/quote',headers=auth[role],json=ADDRESS)
    assert response.status_code==200,response.text
    return response.json()


def test_cart_delivery_order_lifecycle(commerce):
    client,conn,auth,users,ids=commerce
    assert add(client,auth,ids[0],2).status_code==200
    assert add(client,auth,ids[1],1).status_code==200
    for _ in range(2):
        cart=client.get('/cart',headers=auth['pending']).json()
        assert cart['count']==3 and cart['subtotal']=='27.77'
    assert conn.execute('SELECT quantity FROM marketplace.cart_items WHERE customer_id=%s AND product_id=%s',(users[2]['user_id'],ids[0])).fetchone()['quantity']==2
    assert client.get('/cart',headers=auth['admin']).json()['items']==[]
    assert add(client,auth,ids[0],4).status_code==409
    assert client.patch(f'/cart/items/{ids[0]}',headers=auth['pending'],json={'quantity':6}).status_code==409
    assert client.patch(f'/cart/items/{ids[0]}',headers=auth['admin'],json={'quantity':0}).status_code==200
    assert client.get('/cart',headers=auth['pending']).json()['count']==3
    assert add(client,auth,ids[0],0).status_code==422
    assert client.post('/delivery/quote',headers=auth['pending'],json={**ADDRESS,'area':'unsupported'}).status_code==422
    q=get_quote(client,auth)
    assert q['subtotal']=='27.77' and q['delivery_fee']=='23.00' and q['delivery_discount']=='4.60' and q['total']=='46.17'
    assert 'commission' not in str(q) and 'seller_earnings' not in str(q)
    key=str(uuid4())
    payload={'quote_id':q['quote_id'],'idempotency_key':key}
    assert client.post('/orders',headers=auth['pending'],json={**payload,'total':'0'}).status_code==422
    placed=client.post('/orders',headers=auth['pending'],json=payload)
    assert placed.status_code==201,placed.text
    order=placed.json();oid=order['id']
    assert order['payment_status']=='unpaid' and order['status']=='pending_payment'
    assert 'commission' not in str(order) and 'seller_earnings' not in str(order)
    assert client.get('/cart',headers=auth['pending']).json()['count']==0
    for _ in range(2):
        retry=client.post('/orders',headers=auth['pending'],json=payload)
        assert retry.status_code==201 and retry.json()['id']==oid
    assert conn.execute('SELECT count(*) AS n FROM marketplace.orders WHERE quote_id=%s',(q['quote_id'],)).fetchone()['n']==1
    assert client.post('/orders',headers=auth['pending'],json={**payload,'idempotency_key':str(uuid4())}).status_code==409
    assert client.get(f'/orders/{oid}',headers=auth['admin']).status_code==404
    assert client.post(f'/orders/{oid}/cancel',headers=auth['admin']).status_code==404
    assert client.get('/admin/orders',headers=auth['pending']).status_code==403
    assert client.get('/seller/orders',headers=auth['pending']).status_code==403
    sellers=[]
    for role,pid in zip(('seller','other'),ids):
        view=client.get(f'/seller/orders/{oid}',headers=auth[role])
        assert view.status_code==200,view.text
        body=view.json();sellers.append(body)
        assert len(body['sellers'])==1 and body['sellers'][0]['items'][0]['product_id']==pid
        assert 'total' not in body and 'customer_id' not in body
        assert client.patch(f'/seller/orders/{oid}/status',headers=auth[role],json={'status':'shipped'}).status_code==409
    assert sellers[0]['sellers'][0]['commission']=='1.00'
    assert sellers[1]['sellers'][0]['commission']=='0.39'
    admin=client.get(f'/admin/orders/{oid}',headers=auth['admin']).json()
    assert len(admin['sellers'])==2 and admin['total']=='46.17'
    assert client.patch(f'/admin/orders/{oid}/status',headers=auth['admin'],json={'status':'delivered'}).status_code==409
    # A seller can cancel only its own fulfilment, without restoring other stock.
    assert client.patch(f'/seller/orders/{oid}/status',headers=auth['seller'],json={'status':'cancelled'}).status_code==200
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(ids[0],)).fetchone()['stock']==5
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(ids[1],)).fetchone()['stock']==4
    assert client.get(f'/orders/{oid}',headers=auth['pending']).json()['status']=='pending_payment'
    for _ in range(2):
        cancelled=client.post(f'/orders/{oid}/cancel',headers=auth['pending'])
        assert cancelled.status_code==200 and cancelled.json()['status']=='cancelled'
    assert all(conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['stock']==5 for pid in ids)
    # Archiving cannot break the order's immutable product snapshot/reference.
    conn.execute("UPDATE marketplace.products SET status='archived',name='Changed listing' WHERE id=%s",(ids[0],))
    snapshot=client.get(f'/orders/{oid}',headers=auth['pending']).json()
    assert snapshot['sellers'][0]['items'][0]['product']['name']=='Synthetic commerce test'


def test_quotes_revalidate_rules_prices_and_stock(commerce):
    client,conn,auth,users,ids=commerce
    assert add(client,auth,ids[0]).status_code==200
    q=get_quote(client,auth)
    conn.execute('UPDATE marketplace.products SET price=12 WHERE id=%s',(ids[0],))
    assert client.post('/orders',headers=auth['pending'],json={'quote_id':q['quote_id'],'idempotency_key':str(uuid4())}).status_code==409
    assert client.get('/cart',headers=auth['pending']).json()['count']==1
    q=get_quote(client,auth)
    assert client.post('/admin/delivery-policy',headers=auth['admin'],json={**POLICY,'discount_percent':'10'}).status_code==200
    assert client.post('/orders',headers=auth['pending'],json={'quote_id':q['quote_id'],'idempotency_key':str(uuid4())}).status_code==409
    conn.execute("UPDATE marketplace.products SET status='hidden' WHERE id=%s",(ids[0],))
    cart=client.get('/cart',headers=auth['pending'])
    assert cart.status_code==200 and cart.json()['items'][0]['available'] is False
    assert add(client,auth,ids[0]).status_code==409
    assert client.post('/delivery/quote',headers=auth['pending'],json=ADDRESS).status_code==409
    assert client.patch(f'/cart/items/{ids[0]}',headers=auth['pending'],json={'quantity':0}).status_code==200
    assert client.get('/cart',headers=auth['pending']).json()['count']==0
    conn.execute('UPDATE marketplace.delivery_policy SET active=false')
    assert client.post('/delivery/quote',headers=auth['pending'],json=ADDRESS).status_code==503


def test_buy_now_only_clears_purchased_unit_and_quote_ownership(commerce):
    client,conn,auth,users,ids=commerce
    assert add(client,auth,ids[0],3).status_code==200
    assert add(client,auth,ids[1],2).status_code==200
    quote=client.post('/delivery/quote',headers=auth['pending'],json={**ADDRESS,'product_id':ids[0]})
    assert quote.status_code==200,quote.text
    q=quote.json()
    assert q['subtotal']=='10.01' and q['delivery_fee']=='11.50' and q['delivery_discount']=='0.00'
    payload={'quote_id':q['quote_id'],'idempotency_key':str(uuid4())}
    assert client.post('/orders',headers=auth['admin'],json=payload).status_code==404
    response=client.post('/orders',headers=auth['pending'],json=payload)
    assert response.status_code==201,response.text
    cart=client.get('/cart',headers=auth['pending']).json()
    assert cart['count']==4 and all(i['quantity']==2 for i in cart['items'])
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(ids[0],)).fetchone()['stock']==4
    assert client.get('/seller/commissions',headers=auth['pending']).status_code==403
    assert client.get('/admin/delivery-policy',headers=auth['pending']).status_code==403
    assert client.post('/admin/delivery-policy',headers=auth['pending'],json=POLICY).status_code==403
    assert 'pending_commission' in client.get('/seller/commissions',headers=auth['seller']).json()


@pytest.mark.parametrize('basis,fee',[('seller','11.50'),('listing','23.00')])
def test_two_listings_from_same_seller_charge_basis(commerce,basis,fee):
    client,conn,auth,users,ids=commerce
    conn.execute('UPDATE marketplace.products SET seller_id=%s WHERE id=%s',(users[0]['user_id'],ids[1]))
    assert client.post('/admin/delivery-policy',headers=auth['admin'],json={**POLICY,'charge_basis':basis}).status_code==200
    assert add(client,auth,ids[0]).status_code==200
    assert add(client,auth,ids[1]).status_code==200
    assert get_quote(client,auth)['delivery_fee']==fee


@pytest.mark.parametrize('basis,mode,fee,discount',[
 ('seller','replace','23.00','4.60'),('listing','replace','23.00','4.60'),
 ('order','replace','11.50','2.30'),('order','add','18.00','3.60')])
def test_configured_delivery_bases(commerce,basis,mode,fee,discount):
    client,conn,auth,users,ids=commerce
    assert client.post('/admin/delivery-policy',headers=auth['admin'],json={**POLICY,'charge_basis':basis,'product_fee_mode':mode}).status_code==200
    assert add(client,auth,ids[0],1).status_code==200
    assert add(client,auth,ids[1],1).status_code==200
    q=get_quote(client,auth)
    assert q['delivery_fee']==fee and q['delivery_discount']==discount
    assert Decimal(q['total'])==Decimal(q['subtotal'])+Decimal(fee)-Decimal(discount)


def test_delivery_eligibility_and_seller_threshold(commerce):
    client,conn,auth,users,ids=commerce
    assert add(client,auth,ids[0],1).status_code==200
    assert add(client,auth,ids[1],1).status_code==200
    assert client.post('/admin/delivery-policy',headers=auth['admin'],json={**POLICY,'combine_sellers':False}).status_code==200
    assert get_quote(client,auth)['delivery_discount']=='0.00'
    assert client.post('/admin/delivery-policy',headers=auth['admin'],json={**POLICY,'eligible_categories':['Books']}).status_code==200
    assert get_quote(client,auth)['delivery_discount']=='0.00'
    assert client.post('/admin/delivery-policy',headers=auth['admin'],json={**POLICY,'zones':[{**POLICY['zones'][0],'discount_eligible':False}]}).status_code==200
    assert get_quote(client,auth)['delivery_discount']=='0.00'


def test_seller_fee_quotes_without_area_policy(commerce):
    client, conn, auth, users, ids = commerce
    # Rollback-only: exercise the same empty policy state as a new installation.
    conn.execute('DELETE FROM marketplace.delivery_policy')
    areas = client.get('/delivery/areas', headers=auth['pending']).json()
    assert areas == {'configured': True, 'source': 'seller_fees', 'zones': []}
    assert add(client, auth, ids[0], 2).status_code == 200
    assert add(client, auth, ids[1], 1).status_code == 200
    q = get_quote(client, auth)
    assert q['subtotal'] == '27.77'
    assert q['delivery_fee'] == '9.75'  # Delivery is charged for all three units.
    assert q['delivery_discount'] == '0.00'
    assert q['total'] == '37.52'
    placed = client.post('/orders', headers=auth['pending'], json={
        'quote_id': q['quote_id'], 'idempotency_key': str(uuid4())})
    assert placed.status_code == 201, placed.text
    assert placed.json()['total'] == '37.52'


def test_disabled_area_policy_does_not_enable_seller_fallback(commerce):
    client, conn, auth, users, ids = commerce
    conn.execute('UPDATE marketplace.delivery_policy SET active=false')
    assert client.get('/delivery/areas', headers=auth['pending']).json()['configured'] is False
    assert add(client, auth, ids[0]).status_code == 200
    assert client.post('/delivery/quote', headers=auth['pending'], json=ADDRESS).status_code == 503


def test_seller_fee_changes_invalidate_quote(commerce):
    client, conn, auth, users, ids = commerce
    conn.execute('DELETE FROM marketplace.delivery_policy')
    assert add(client, auth, ids[0]).status_code == 200
    q = get_quote(client, auth)
    conn.execute('UPDATE marketplace.products SET delivery_fee=delivery_fee+1 WHERE id=%s', (ids[0],))
    response = client.post('/orders', headers=auth['pending'], json={
        'quote_id': q['quote_id'], 'idempotency_key': str(uuid4())})
    assert response.status_code == 409
