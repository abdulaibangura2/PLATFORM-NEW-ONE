"""Isolated committed Neon workflows; no live marketplace records modified."""
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from contextlib import contextmanager
import psycopg
from psycopg.rows import dict_row
import pytest
from app.auctions import AuctionInput, BidInput, close_one, close_due
from app.config import Settings
from pathlib import Path
import json
from app.platform import redact, Conversation
from test_commerce_concurrency import isolated, together
from test_commerce import ADDRESS


def test_validation_and_contact_redaction():
    for text in ('Call +232 76 123 456', 'Phone (076) 123-456', '+23276123456'):
        assert '123' not in redact(text)
    assert redact('Can I buy 2 items?') == 'Can I buy 2 items?'
    with pytest.raises(ValueError):
        Conversation()
    with pytest.raises(ValueError):
        BidInput(amount='NaN',submission_key=uuid4())
    with pytest.raises(ValueError):
        AuctionInput(product_id=uuid4(),starting_price='1',increment='1',starts_at=datetime.now(),ends_at=datetime.now()+timedelta(hours=1),submission_key=uuid4())


def test_seller_wizard_details_persist_without_changing_approval(isolated):
    client,conn,auth,pid=isolated
    body={'business_name':'Stored business','address':'10 Test Street','shop_name':'Stored shop','shop_address':'10 Test Street',
          'bank_name':'Test bank name','account_holder':'Test holder','identity_declared':True,'accept_terms':True}
    assert client.patch('/seller/profile',headers=auth['buyer_a'],json=body).status_code==403
    assert client.patch('/seller/profile',headers=auth['admin'],json=body).status_code==403
    result=client.patch('/seller/profile',headers=auth['seller'],json=body)
    assert result.status_code==200,result.text
    application=client.get('/seller/application',headers=auth['seller']).json()['application']
    assert application['bank_name']=='Test bank name' and application['account_holder']=='Test holder'
    assert application['identity_declared'] and application['terms_accepted_at']
    assert application['status']=='approved'
    basic={k:v for k,v in body.items() if k not in ('bank_name','account_holder','identity_declared','accept_terms')}
    assert client.patch('/seller/profile',headers=auth['seller'],json=basic).status_code==200
    assert client.get('/seller/application',headers=auth['seller']).json()['application']['bank_name']=='Test bank name'
    assert client.patch('/seller/profile',headers=auth['seller'],json={**body,'status':'approved'}).status_code==422
    assert client.patch('/seller/profile',headers=auth['seller'],json={**body,'accept_terms':False}).status_code==422


def create_auction(client,conn,auth,pid):
    now=conn.execute('SELECT clock_timestamp() AS now').fetchone()['now']
    payload={'product_id':pid,'starting_price':'10.00','increment':'1.00','starts_at':(now+timedelta(minutes=1)).isoformat(),
             'ends_at':(now+timedelta(minutes=5)).isoformat(),'submission_key':str(uuid4())}
    response=client.post('/seller/auctions',headers=auth['seller'],json=payload)
    assert response.status_code==201,response.text
    retry=client.post('/seller/auctions',headers=auth['seller'],json=payload)
    assert retry.status_code==201 and retry.json()['id']==response.json()['id']
    return response.json()['id']


def test_bid_race_close_winner_claim_and_cancel(isolated):
    client,conn,auth,pid=isolated
    aid=create_auction(client,conn,auth,pid)
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['stock']==0
    body={'amount':'10.00','submission_key':str(uuid4())}
    assert client.post(f'/auctions/{aid}/bids',headers=auth['buyer_a'],json=body).status_code==409
    conn.execute("UPDATE marketplace.auctions SET starts_at=clock_timestamp()-interval '1 minute' WHERE id=%s",(aid,))
    assert client.post(f'/auctions/{aid}/bids',headers=auth['seller'],json=body).status_code==403
    replies=together([lambda role=role:client.post(f'/auctions/{aid}/bids',headers=auth[role],json=body) for role in ('buyer_a','buyer_b')])
    assert sorted(r.status_code for r in replies)==[200,409],[r.text for r in replies]
    winner='buyer_a' if replies[0].status_code==200 else 'buyer_b'
    assert client.post(f'/auctions/{aid}/bids',headers=auth[winner],json=body).status_code==200
    assert conn.execute('SELECT count(*) AS n FROM marketplace.auction_bids WHERE auction_id=%s',(aid,)).fetchone()['n']==1
    conn.execute("UPDATE marketplace.auctions SET ends_at=clock_timestamp()-interval '1 second' WHERE id=%s",(aid,))
    assert client.post(f'/auctions/{aid}/bids',headers=auth[winner],json={'amount':'20','submission_key':str(uuid4())}).status_code==409
    # Exactly the same transaction used by the worker, invoked without an open app.
    row=conn.execute('SELECT * FROM marketplace.auctions WHERE id=%s FOR UPDATE',(aid,)).fetchone()
    close_one(conn,row)
    close_one(conn,conn.execute('SELECT * FROM marketplace.auctions WHERE id=%s',(aid,)).fetchone())
    assert conn.execute("SELECT count(*) AS n FROM marketplace.notifications WHERE title='Auction won'").fetchone()['n']==1
    loser='buyer_b' if winner=='buyer_a' else 'buyer_a'
    assert client.post(f'/auctions/{aid}/delivery-quote',headers=auth[loser],json=ADDRESS).status_code==409
    quoted=client.post(f'/auctions/{aid}/delivery-quote',headers=auth[winner],json=ADDRESS)
    assert quoted.status_code==200,quoted.text
    payload={'quote_id':quoted.json()['quote_id'],'idempotency_key':str(uuid4())}
    assert client.post('/orders',headers=auth[winner],json=payload).status_code==409
    responses=together([lambda:client.post(f'/auctions/{aid}/winner-order',headers=auth[winner],json=payload) for _ in range(2)])
    assert all(r.status_code==200 for r in responses),[r.text for r in responses]
    assert responses[0].json()['id']==responses[1].json()['id']
    assert 'commission' not in responses[0].text and 'seller_earnings' not in responses[0].text
    oid=responses[0].json()['id']
    assert responses[0].json()['payment_status']=='unpaid'
    assert conn.execute('SELECT count(*) AS n FROM marketplace.orders').fetchone()['n']==1
    for _ in range(2):
        assert client.post(f'/orders/{oid}/cancel',headers=auth[winner]).status_code==200
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['stock']==1
    assert client.post(f'/auctions/{aid}/winner-order',headers=auth[winner],json=payload).json()['id']==oid


def test_no_bid_close_releases_stock_once(isolated):
    client,conn,auth,pid=isolated
    aid=create_auction(client,conn,auth,pid)
    conn.execute("UPDATE marketplace.auctions SET starts_at=clock_timestamp()-interval '2 minutes',ends_at=clock_timestamp()-interval '1 minute' WHERE id=%s",(aid,))
    class IsolatedPool:
        @contextmanager
        def connection(self):
            with psycopg.connect(Settings().connection_string(),row_factory=dict_row) as actual:
                yield type(conn)(actual)
    pool=IsolatedPool()
    # Two competing service workers; each uses a real independent transaction.
    together([lambda:close_due(pool),lambda:close_due(pool)])
    close_due(pool)
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['stock']==1
    assert conn.execute("SELECT count(*) AS n FROM marketplace.activity_events WHERE kind='auction_closed'").fetchone()['n']==1


def test_auction_snapshot_image_access_after_last_unit_reserved(isolated):
    client,conn,auth,pid=isolated
    key='users/test/'+str(uuid4())
    conn.execute('UPDATE marketplace.products SET images=%s::jsonb WHERE id=%s',(json.dumps([key]),pid))
    aid=create_auction(client,conn,auth,pid)
    customer=conn.execute('SELECT user_id FROM marketplace.profiles WHERE user_id NOT IN (SELECT user_id FROM marketplace.seller_applications) AND user_id NOT IN (SELECT user_id FROM marketplace.role_assignments) LIMIT 1').fetchone()['user_id']
    # Execute the exact media service SQL, with the fixture rewriting only schema names.
    source=(Path(__file__).resolve().parents[2]/'server'/'media-access.mjs').read_text(encoding='utf-8')
    query=source.split('`',2)[1].replace('$1','%(uid)s').replace('$2','%(keys)s')
    def keys():
        return [r['key'] for r in conn.execute(query,{'uid':customer,'keys':[key]}).fetchall()]
    assert conn.execute('SELECT stock FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['stock']==0
    assert keys()==[key]
    conn.execute("UPDATE marketplace.auctions SET status='hidden' WHERE id=%s",(aid,))
    assert keys()==[]
    conn.execute("UPDATE marketplace.auctions SET status='closed' WHERE id=%s",(aid,))
    assert keys()==[key]


def test_accounts_messaging_disputes_settings_and_restrictions(isolated):
    client,conn,auth,pid=isolated
    customer=auth['buyer_a'];seller=auth['seller'];admin=auth['admin']
    assert client.get('/seller/reports',headers=customer).status_code==403
    assert client.get('/admin/conversations',headers=seller).status_code==403
    a=client.post('/me/addresses',headers=customer,json={**ADDRESS,'is_default':True})
    assert a.status_code==200,a.text
    assert client.get('/me/addresses',headers=auth['buyer_b']).json()==[]
    assert client.patch('/me/addresses/'+a.json()['id'],headers=auth['buyer_b'],json=ADDRESS).status_code==404
    assert client.post('/me/preferences',headers=customer,json={'time_zone':'Africa/Freetown','show_read_notifications':False,'payment_preference':'bank'}).status_code==200
    assert client.get('/me/preferences',headers=customer).json()['payment_preference']=='bank'
    assert client.post('/me/saved-products/'+pid,headers=customer,json={'saved':True}).status_code==200
    assert client.get('/me/saved-products',headers=customer).json()[0]['product_id']==pid
    conversation=client.post('/conversations',headers=customer,json={'product_id':pid})
    assert conversation.status_code==200,conversation.text
    cid=conversation.json()['id']
    assert client.post('/conversations',headers=customer,json={'product_id':pid}).json()['id']==cid
    assert client.get(f'/conversations/{cid}/messages',headers=auth['buyer_b']).status_code==404
    msg={'body':'Please call +232 76 123 456','submission_key':str(uuid4())}
    for _ in range(2):
        sent=client.post(f'/conversations/{cid}/messages',headers=customer,json=msg)
        assert sent.status_code==200,sent.text
        assert '123' not in sent.json()['body']
    assert len(client.get(f'/conversations/{cid}/messages',headers=seller).json())==1
    assert client.get(f'/admin/conversations/{cid}/messages',headers=admin).status_code==200
    assert conn.execute("SELECT count(*) AS n FROM marketplace.activity_events WHERE kind='conversation_monitored'").fetchone()['n']==1
    assert client.post('/cart/items',headers=customer,json={'product_id':pid,'quantity':1}).status_code==200
    q=client.post('/delivery/quote',headers=customer,json=ADDRESS).json()
    o=client.post('/orders',headers=customer,json={'quote_id':q['quote_id'],'idempotency_key':str(uuid4())}).json()
    oid=o['id'];sid=o['sellers'][0]['seller_id']
    d=client.post(f'/orders/{oid}/disputes',headers=customer,json={'seller_id':sid,'reason':'Item question needs review'})
    assert d.status_code==200,d.text
    did=d.json()['id']
    assert client.post(f'/seller/disputes/{did}/respond',headers=auth['buyer_b'],json={'response':'A response'}).status_code==403
    assert client.post(f'/seller/disputes/{did}/respond',headers=seller,json={'response':'Seller response'}).status_code==200
    assert client.post(f'/admin/disputes/{did}/resolve',headers=admin,json={'status':'resolved','resolution':'Reviewed without financial action'}).status_code==200
    assert client.post(f'/admin/disputes/{did}/resolve',headers=admin,json={'status':'resolved','resolution':'Second review'}).status_code==409
    assert client.get('/admin/reports',headers=admin).json()['paid_revenue']=='0.00'
    uid=conn.execute('SELECT customer_id FROM marketplace.orders WHERE id=%s',(oid,)).fetchone()['customer_id']
    assert client.post(f'/admin/users/{uid}/restriction',headers=admin,json={'blocked':True,'reason':'Test restriction'}).status_code==200
    for path in ('/products','/cart','/me/disputes','/conversations','/auctions'):
        assert client.get(path,headers=customer).status_code==403,path
    assert client.get('/me',headers=customer).status_code==200
    assert client.post(f'/admin/users/{uid}/restriction',headers=admin,json={'blocked':False,'reason':'Test lift'}).status_code==200
    settings={'auction_creation_enabled':False,'bidding_enabled':False,'messaging_enabled':False,'maintenance_mode':False}
    assert client.post('/admin/settings',headers=admin,json=settings).status_code==200
    assert client.post(f'/conversations/{cid}/messages',headers=customer,json={'body':'Another message','submission_key':str(uuid4())}).status_code==409
    assert client.post('/admin/settings',headers=admin,json={**settings,'maintenance_mode':True}).status_code==200
    assert client.post('/cart/items',headers=customer,json={'product_id':pid,'quantity':1}).status_code==503
    assert client.get('/admin/settings',headers=admin).status_code==200


def test_auction_creation_notifications_and_retry(isolated):
    client, conn, auth, pid = isolated
    conn.execute("UPDATE marketplace.profiles SET role='customer'")
    owner = conn.execute('SELECT seller_id FROM marketplace.products WHERE id=%s', (pid,)).fetchone()['seller_id']
    conn.execute("UPDATE marketplace.profiles SET role='seller' WHERE user_id=%s", (owner,))
    aid = create_auction(client, conn, auth, pid)  # Includes retry of the same submission.
    for role in ('buyer_a', 'buyer_b'):
        response = client.get('/me/notifications', headers=auth[role])
        assert response.status_code == 200
        notices = [n for n in response.json() if n['target'].get('auction_id') == aid]
        assert len(notices) == 1
        assert notices[0]['title'] == 'Auction created'
        assert notices[0]['target']['product_name'] == 'Concurrency test item'
    response = client.get('/admin/notifications', headers=auth['admin'])
    assert response.status_code == 200
    assert len([n for n in response.json() if n['target'].get('auction_id') == aid]) == 1
