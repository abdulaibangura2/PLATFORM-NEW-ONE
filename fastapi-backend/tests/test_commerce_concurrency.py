"""Concurrent committed requests against isolated tables in the SAME Neon DB.

Production marketplace data/rates are never modified. The generated schema is
dropped after each test, and only existing provider identities are referenced.
"""
import hashlib
import os
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import httpx
import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.rows import dict_row
from app.config import Settings
from app.db import connection
from app.main import create_app
from test_commerce import POLICY, ADDRESS


@pytest.fixture
def isolated():
    if os.environ.get('RUN_DB_TESTS')!='1':
        pytest.skip('Set RUN_DB_TESTS=1 for real concurrency tests')
    settings=Settings()
    schema='commerce_test_'+uuid4().hex
    # schema is generated here, never supplied by a request or environment.
    assert schema.startswith('commerce_test_') and len(schema)==46
    admin_conn=psycopg.connect(settings.connection_string(),autocommit=True,row_factory=dict_row)
    created=False
    try:
        users=admin_conn.execute('''SELECT p.* FROM marketplace.profiles p JOIN neon_auth."user" u ON u.id::text=p.user_id
            WHERE u.banned IS NOT TRUE ORDER BY p.user_id LIMIT 4''').fetchall()
        if len(users)<4:
            pytest.skip('Need four existing identities; no auth identities will be created')
        admin_conn.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(schema)));created=True
        tables=['profiles','sessions','seller_applications','role_assignments','products','cart_items','delivery_policy','delivery_quotes','orders','order_sellers','order_items',
                'account_restrictions','platform_settings','user_preferences','addresses','saved_products','auctions','auction_bids','activity_events','notifications','notification_reads','conversations','messages','disputes']
        for table in tables:
            admin_conn.execute(sql.SQL('CREATE TABLE {}.{} (LIKE marketplace.{} INCLUDING ALL)').format(sql.Identifier(schema),sql.Identifier(table),sql.Identifier(table)))
        class Connection:
            def __init__(self,conn):self.conn=conn
            def execute(self,query,params=None):
                return self.conn.execute(query.replace('marketplace.',f'"{schema}".'),params)
        setup=Connection(admin_conn)
        # Validate the pending migration only on disposable test tables.
        setup.execute((Path(__file__).parents[1] / 'migrations' / '013_admin_order_confirmation.sql').read_text())
        setup.execute('INSERT INTO marketplace.platform_settings(id) VALUES(true)')
        auth={}
        for role,u in zip(('seller','buyer_a','buyer_b','admin'),users):
            admin_conn.execute(sql.SQL('INSERT INTO {}.profiles SELECT * FROM marketplace.profiles WHERE user_id=%s').format(sql.Identifier(schema)),(u['user_id'],))
            if role=='seller':
                setup.execute("INSERT INTO marketplace.seller_applications(id,user_id,business_name,phone,status) VALUES(%s,%s,'Concurrency tests','+23276000000','approved')",(uuid4(),u['user_id']))
            if role=='admin':
                setup.execute("INSERT INTO marketplace.role_assignments(user_id,role,granted_by) VALUES(%s,'admin','isolated-test')",(u['user_id'],))
            token=uuid4().hex+uuid4().hex
            setup.execute("INSERT INTO marketplace.sessions(token_hash,user_id,expires_at,otp_verified) VALUES(%s,%s,now()+interval '1 hour',true)",(hashlib.sha256(token.encode()).hexdigest(),u['user_id']))
            auth[role]={'Authorization':f'Bearer {token}'}
        pid=str(uuid4())
        setup.execute('''INSERT INTO marketplace.products(id,seller_id,name,description,category,price,original_price,stock,condition,images,location)
         VALUES(%s,%s,'Concurrency test item','Description','Electronics',10,10,1,'New','[]'::jsonb,'Test')''',(pid,users[0]['user_id']))
        app=create_app(settings,pool=object(),transport=httpx.MockTransport(lambda _:httpx.Response(200,json={})))
        def connect():
            with psycopg.connect(settings.connection_string(),row_factory=dict_row) as conn:
                yield Connection(conn)
        app.dependency_overrides[connection]=connect
        with TestClient(app) as client:
            response=client.post('/admin/delivery-policy',headers=auth['admin'],json=POLICY)
            assert response.status_code==200,response.text
            yield client,setup,auth,pid
    finally:
        if created:
            admin_conn.execute(sql.SQL('DROP SCHEMA {} CASCADE').format(sql.Identifier(schema)))
        admin_conn.close()


def together(actions):
    barrier=Barrier(len(actions))
    def run(action):
        barrier.wait(timeout=20)
        return action()
    with ThreadPoolExecutor(max_workers=len(actions)) as pool:
        return list(pool.map(run,actions))


@pytest.mark.parametrize('duplicate',[False,True])
def test_atomic_stock_idempotency_and_cancellation(isolated,duplicate):
    client,conn,auth,pid=isolated
    requests=[]
    for role in ('buyer_a','buyer_b'):
        assert client.post('/cart/items',headers=auth[role],json={'product_id':pid,'quantity':1}).status_code==200
        quote=client.post('/delivery/quote',headers=auth[role],json=ADDRESS)
        assert quote.status_code==200,quote.text
        requests.append((role,{'quote_id':quote.json()['quote_id'],'idempotency_key':str(uuid4())}))
    if duplicate:requests[1]=requests[0]
    replies=together([lambda role=role,body=body:client.post('/orders',headers=auth[role],json=body) for role,body in requests])
    assert sorted(r.status_code for r in replies)==([201,201] if duplicate else [201,409]),[r.text for r in replies]
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['stock']==0
    assert conn.execute('SELECT count(*) AS n FROM marketplace.orders').fetchone()['n']==1
    if duplicate:assert replies[0].json()['id']==replies[1].json()['id']
    winner=next(i for i,r in enumerate(replies) if r.status_code==201)
    role=requests[winner][0];oid=replies[winner].json()['id']
    # Two simultaneous cancellations restore the one reserved unit exactly once.
    cancelled=together([lambda:client.post(f'/orders/{oid}/cancel',headers=auth[role]) for _ in range(2)])
    assert all(r.status_code==200 for r in cancelled),[r.text for r in cancelled]
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['stock']==1
    assert conn.execute('SELECT count(*) AS n FROM marketplace.order_items WHERE stock_restored=true').fetchone()['n']==1
    loser='buyer_b' if role=='buyer_a' else 'buyer_a'
    assert client.get(f'/orders/{oid}',headers=auth[loser]).status_code==404


def test_confirmation_permissions_and_concurrent_retries(isolated):
    client,conn,auth,pid=isolated
    assert client.post('/cart/items',headers=auth['buyer_a'],json={'product_id':pid,'quantity':1}).status_code==200
    quote=client.post('/delivery/quote',headers=auth['buyer_a'],json=ADDRESS)
    assert quote.status_code==200,quote.text
    placed=client.post('/orders',headers=auth['buyer_a'],json={'quote_id':quote.json()['quote_id'],'idempotency_key':str(uuid4())})
    assert placed.status_code==201,placed.text
    oid=placed.json()['id']
    confirm=f'/admin/orders/{oid}/confirm'
    assert client.post(confirm).status_code==401
    for role in ('seller','buyer_a','buyer_b'):
        assert client.post(confirm,headers=auth[role]).status_code==403
    assert client.post(confirm,headers=auth['admin']).status_code==409
    assert conn.execute('SELECT confirmed_at FROM marketplace.orders WHERE id=%s',(oid,)).fetchone()['confirmed_at'] is None
    paid=client.post(f'/orders/{oid}/simulate-payment',headers=auth['buyer_a'],json={})
    assert paid.status_code==200,paid.text
    assert paid.json()['status']=='pending_confirmation'
    for role in ('seller','admin'):
        for status in ('processing','shipped','delivered'):
            assert client.patch(f'/{role}/orders/{oid}/status',headers=auth[role],json={'status':status}).status_code==409
    replies=together([lambda:client.post(confirm,headers=auth['admin']) for _ in range(4)])
    assert all(r.status_code==200 and r.json()['status']=='confirmed' for r in replies),[r.text for r in replies]
    before=conn.execute('SELECT confirmed_at,confirmed_by,updated_at FROM marketplace.orders WHERE id=%s',(oid,)).fetchone()
    assert before['confirmed_at'] is not None and before['confirmed_by'] is not None
    events=conn.execute("SELECT count(*) AS n FROM marketplace.activity_events WHERE record_id=%s AND kind='order_confirmed'",(oid,)).fetchone()['n']
    assert events==2  # One event for the buyer and one for the seller.
    notifications=conn.execute('SELECT count(*) AS n FROM marketplace.notifications').fetchone()['n']
    assert client.post(confirm,headers=auth['admin']).status_code==200
    assert conn.execute('SELECT confirmed_at,confirmed_by,updated_at FROM marketplace.orders WHERE id=%s',(oid,)).fetchone()==before
    assert conn.execute('SELECT count(*) AS n FROM marketplace.notifications').fetchone()['n']==notifications
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['stock']==0
    for status in ('shipped','delivered'):
        response=client.patch(f'/seller/orders/{oid}/status',headers=auth['seller'],json={'status':status})
        assert response.status_code==200,response.text
        retry=client.post(confirm,headers=auth['admin'])
        assert retry.status_code==200 and retry.json()['status']==status
    assert conn.execute("SELECT count(*) AS n FROM marketplace.activity_events WHERE record_id=%s AND kind='order_confirmed'",(oid,)).fetchone()['n']==events
