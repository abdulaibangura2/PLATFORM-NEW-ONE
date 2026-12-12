"""Real committed, isolated delivery/ownership checks; no production messages changed."""
from uuid import uuid4
from test_commerce_concurrency import isolated


def test_message_reaches_listing_owner_and_reply_reaches_buyer(isolated):
    client,conn,auth,pid=isolated
    sid=conn.execute('SELECT seller_id FROM marketplace.products WHERE id=%s',(pid,)).fetchone()['seller_id']
    # Find the other buyer identity from its own authoritative /me response.
    other=client.get('/me',headers=auth['buyer_b']).json()['user_id']
    conn.execute("INSERT INTO marketplace.seller_applications(id,user_id,business_name,phone,status) VALUES(%s,%s,'Other seller','+23276000000','approved')",(uuid4(),other))
    created=client.post('/conversations',headers=auth['buyer_a'],json={'product_id':pid})
    assert created.status_code==200,created.text
    thread=created.json();cid=thread['id']
    assert thread['seller_id']==sid and thread['seller_available'] is True
    assert thread['counterparty_name']==thread['seller_name']
    body={'body':'Buyer enquiry for the listing owner','submission_key':str(uuid4())}
    sent=client.post(f'/conversations/{cid}/messages',headers=auth['buyer_a'],json=body)
    assert sent.status_code==200,sent.text
    assert client.get('/me/notifications/unread-count',headers=auth['seller']).json()['count']==1
    assert client.get('/me/notifications/unread-count',headers=auth['buyer_b']).json()['count']==0
    # Retrying a send must not create a second unread notification.
    assert client.post(f'/conversations/{cid}/messages',headers=auth['buyer_a'],json=body).status_code==200
    assert client.get('/me/notifications/unread-count',headers=auth['seller']).json()['count']==1
    received=client.get('/conversations',headers=auth['seller'])
    assert received.status_code==200,received.text
    row=next(c for c in received.json() if c['id']==cid)
    assert row['last_message']==body['body'] and row['subject']=='Concurrency test item'
    assert row['counterparty_name']==row['customer_name']
    assert not any(k in row for k in ('phone','email','address'))
    assert not any(c['id']==cid for c in client.get('/conversations',headers=auth['buyer_b']).json())
    assert client.get(f'/conversations/{cid}',headers=auth['buyer_b']).status_code==404
    assert client.get(f'/conversations/{cid}/messages',headers=auth['buyer_b']).status_code==404
    assert client.get(f'/conversations/{cid}',headers=auth['seller']).json()['id']==cid
    assert client.get(f'/conversations/{cid}/messages',headers=auth['seller']).json()[0]['body']==body['body']
    notices=client.get('/me/notifications',headers=auth['seller']).json()
    assert any(n['target'].get('conversation_id')==cid for n in notices)
    notice=next(n for n in notices if n['target'].get('conversation_id')==cid)
    assert client.post(f"/me/notifications/{notice['id']}/read",headers=auth['buyer_b']).status_code==404
    assert client.get('/me/notifications/unread-count',headers=auth['seller']).json()['count']==1
    assert client.post(f"/me/notifications/{notice['id']}/read",headers=auth['seller']).status_code==200
    assert client.get('/me/notifications/unread-count',headers=auth['seller']).json()['count']==0
    reply=client.post(f'/conversations/{cid}/messages',headers=auth['seller'],json={'body':'Seller reply saved for buyer','submission_key':str(uuid4())})
    assert reply.status_code==200,reply.text
    buyer=client.get(f'/conversations/{cid}/messages',headers=auth['buyer_a']).json()
    assert buyer[0]['body']=='Seller reply saved for buyer' and buyer[0]['own'] is False
    assert client.get('/conversations',headers=auth['buyer_a']).json()[0]['last_message']=='Seller reply saved for buyer'
    # Existing history stays owned and readable; unavailable sellers cannot receive new enquiries.
    conn.execute("UPDATE marketplace.seller_applications SET status='pending' WHERE user_id=%s",(sid,))
    assert client.get('/conversations',headers=auth['buyer_a']).json()[0]['seller_available'] is False
    assert client.post('/conversations',headers=auth['buyer_a'],json={'product_id':pid}).status_code==409
    assert client.post(f'/conversations/{cid}/messages',headers=auth['buyer_a'],json={'body':'New enquiry','submission_key':str(uuid4())}).status_code==409
    assert client.get(f'/conversations/{cid}/messages',headers=auth['buyer_a']).status_code==200
    assert conn.execute('SELECT count(*) AS n FROM marketplace.messages WHERE conversation_id=%s',(cid,)).fetchone()['n']==2
