"""Real Neon SQL and permission tests, with rollback-only sessions and listings.

The media boundary is mocked here; storage is checked separately by storage-check.mjs.
"""
import hashlib
import os
from uuid import uuid4

import httpx
import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from app.config import Settings
from app.db import connection
from app.main import create_app
from app.products import ProductInput


def values(**changes):
    return dict(name='Rollback product test', category='Electronics', description='Stored description',
                price='123.45', stock=3, deliveryFee='0.10', condition='New',
                images=['users/test/00000000-0000-0000-0000-000000000000'], location='Freetown', **changes)


@pytest.mark.parametrize('field,value', [('price','0'),('price','-1'),('price','1.001'),('price','NaN'),
    ('price',True),('stock',True),('stock',1.5),('stock',-1),('stock',2147483648),
    ('deliveryFee','-1'),('images',[]),('images',['x']*6),('name','  '),('location',''),('description','')])
def test_invalid_product(field,value):
    payload=values()
    payload[field]=value
    with pytest.raises(ValueError):
        ProductInput(**payload)


def test_money_is_decimal():
    result=ProductInput(**values())
    assert str(result.price)=='123.45'
    assert str(result.deliveryFee)=='0.10'


@pytest.fixture
def live_products():
    if os.environ.get('RUN_DB_TESTS')!='1':
        pytest.skip('Set RUN_DB_TESTS=1 for rollback-only Neon tests')
    conn=psycopg.connect(Settings().connection_string(), row_factory=dict_row)
    try:
        users=conn.execute('''SELECT p.user_id FROM marketplace.profiles p JOIN neon_auth."user" u ON u.id::text=p.user_id
            WHERE u.banned IS NOT TRUE ORDER BY p.user_id LIMIT 4''').fetchall()
        if len(users)<4:
            pytest.skip('Need four existing identities; no provider users are created by tests')
        auth={}
        for role,user in zip(('seller','other','pending','admin'),users):
            uid=user['user_id']
            conn.execute('DELETE FROM marketplace.role_assignments WHERE user_id=%s',(uid,))
            conn.execute('DELETE FROM marketplace.seller_applications WHERE user_id=%s',(uid,))
            if role in ('seller','other','pending'):
                conn.execute('''INSERT INTO marketplace.seller_applications(id,user_id,business_name,phone,status)
                 VALUES(%s,%s,'Rollback tests','+23276000000',%s)''',(uuid4(),uid,'pending' if role=='pending' else 'approved'))
            if role=='admin':
                conn.execute("INSERT INTO marketplace.role_assignments(user_id,role,granted_by) VALUES(%s,'admin','rollback-test')",(uid,))
            token=uuid4().hex+uuid4().hex
            conn.execute("INSERT INTO marketplace.sessions(token_hash,user_id,expires_at,otp_verified) VALUES(%s,%s,now()+interval '1 hour',true)",(hashlib.sha256(token.encode()).hexdigest(),uid))
            auth[role]={'Authorization':f'Bearer {token}'}
        calls=[]
        def media(request):
            calls.append(request.url.path)
            import json
            keys=json.loads(request.content)['keys']
            if request.url.path=='/media/verify':
                if keys==['invalid-key']:
                    return httpx.Response(422,json={'error':'Invalid uploaded image.'})
                return httpx.Response(200,json={'ok':True})
            return httpx.Response(200,json={key:'https://storage.example.invalid/signed-photo' for key in keys})
        app=create_app(pool=object(),transport=httpx.MockTransport(media))
        app.dependency_overrides[connection]=lambda:conn
        with TestClient(app) as client:
            yield client,conn,auth,users,calls
    finally:
        conn.rollback()
        conn.close()


def test_product_lifecycle_and_permissions(live_products):
    client,conn,auth,users,calls=live_products
    payload=values()
    assert client.post('/products',json=payload).status_code==401
    assert client.post('/products',headers=auth['pending'],json=payload).status_code==403
    # The admin fixture has no seller application, so it also exercises customer permissions.
    conn.execute('DELETE FROM marketplace.role_assignments WHERE user_id=%s',(users[3]['user_id'],))
    for path in ('/seller/products','/admin/products'):
        assert client.get(path,headers=auth['admin']).status_code==403
    assert client.post('/products',headers=auth['admin'],json=payload).status_code==403
    conn.execute("INSERT INTO marketplace.role_assignments(user_id,role,granted_by) VALUES(%s,'admin','rollback-test')",(users[3]['user_id'],))
    added=client.post('/products',headers=auth['seller'],json=payload)
    assert added.status_code==201, added.text
    pid=added.json()['id']
    catalog=client.get('/products?q=Rollback%20product%20test',headers=auth['pending']).json()
    assert catalog['total']==1 and catalog['items'][0]['id']==pid
    assert catalog['items'][0]['price']=='123.45'
    assert 'seller_email' not in catalog['items'][0] and 'imageKeys' not in catalog['items'][0]
    admin=client.get('/admin/products?q=Rollback%20product%20test',headers=auth['admin']).json()
    assert admin['items'][0]['seller_email']
    mine=client.get('/seller/products',headers=auth['seller']).json()
    assert any(p['id']==pid for p in mine['items'])
    assert not any(p['id']==pid for p in client.get('/seller/products',headers=auth['other']).json()['items'])
    assert client.patch(f'/seller/products/{pid}',headers=auth['other'],json=payload).status_code==404
    assert client.post(f'/seller/products/{pid}/archive',headers=auth['other'],json={}).status_code==404
    for role in ('pending','other'):
        assert client.patch(f'/admin/products/{pid}',headers=auth[role],json={'status':'hidden'}).status_code==403
    assert client.patch(f'/seller/products/{pid}',headers=auth['pending'],json=payload).status_code==403
    changed={**payload,'price':'99.99','stock':0,'name':'Updated rollback product'}
    assert client.patch(f'/seller/products/{pid}',headers=auth['seller'],json=changed).status_code==200
    assert client.get(f'/products/{pid}',headers=auth['pending']).status_code==404
    changed['stock']=7
    assert client.patch(f'/seller/products/{pid}',headers=auth['seller'],json=changed).status_code==200
    refreshed=client.get(f'/products/{pid}',headers=auth['pending']).json()
    assert refreshed['name']==changed['name'] and refreshed['price']=='99.99' and refreshed['stock']==7
    for status in ('hidden','published','archived','published'):
        assert client.patch(f'/admin/products/{pid}',headers=auth['admin'],json={'status':status}).status_code==200
        assert client.get(f'/products/{pid}',headers=auth['pending']).status_code==(200 if status=='published' else 404)
        browse=client.get('/products',params={'q':changed['name']},headers=auth['pending']).json()
        assert any(p['id']==pid for p in browse['items']) == (status=='published')
        if status=='hidden':
            assert client.patch(f'/seller/products/{pid}',headers=auth['seller'],json=changed).status_code==200
            assert client.get(f'/products/{pid}',headers=auth['pending']).status_code==404
    assert client.post(f'/seller/products/{pid}/archive',headers=auth['seller'],json={}).status_code==200
    assert client.get(f'/products/{pid}',headers=auth['pending']).status_code==404
    assert conn.execute('SELECT status FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['status']=='archived'
    assert client.patch(f'/seller/products/{pid}',headers=auth['seller'],json=changed).status_code==409
    assert client.get('/products?limit=0',headers=auth['pending']).status_code==422
    assert client.get('/products?offset=-1',headers=auth['pending']).status_code==422
    assert client.post('/products',headers=auth['seller'],json={**payload,'images':['invalid-key']}).status_code==422
    assert client.post('/products',headers=auth['seller'],json={**payload,'listing_type':'auction'}).status_code==422
    page=client.get('/seller/products?limit=1&offset=0',headers=auth['seller']).json()
    assert page['limit']==1 and len(page['items'])<=1 and page['total']>=1
    assert client.get('/products?category=NoSuchCategory',headers=auth['pending']).json()['items']==[]
    assert '/media/verify' in calls and '/media/resolve' in calls
