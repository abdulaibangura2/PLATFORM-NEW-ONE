"""Account persistence, participant messaging, disputes and operational settings."""
import re
from typing import Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import Field, field_validator, model_validator
from psycopg.types.json import Jsonb
from .auth import principal, seller, admin
from .db import connection
from .models import Input
from .commerce import Address, buyer_lock, find_order
from .events import event

router = APIRouter()


def setting(conn, name):
    row = conn.execute('SELECT * FROM marketplace.platform_settings WHERE id=true').fetchone()
    if row and not row[name]:
        raise HTTPException(409, 'This operation is disabled by the administrator.')


class Preferences(Input):
    time_zone: str = 'Atlantic/Reykjavik'
    show_read_notifications: bool = True
    payment_preference: Literal['mobile', 'card', 'bank'] = 'mobile'

    @field_validator('time_zone')
    @classmethod
    def timezone(cls, value):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError('Choose a valid time zone') from None
        return value


@router.get('/me/preferences')
def preferences(user=Depends(principal), conn=Depends(connection, scope='function')):
    return conn.execute('SELECT time_zone,show_read_notifications,payment_preference FROM marketplace.user_preferences WHERE user_id=%s', (user['user_id'],)).fetchone() or Preferences().model_dump()


@router.post('/me/preferences')
def save_preferences(values: Preferences, user=Depends(principal), conn=Depends(connection, scope='function')):
    return conn.execute('''INSERT INTO marketplace.user_preferences(user_id,time_zone,show_read_notifications,payment_preference) VALUES(%s,%s,%s,%s)
        ON CONFLICT(user_id) DO UPDATE SET time_zone=EXCLUDED.time_zone,show_read_notifications=EXCLUDED.show_read_notifications,
        payment_preference=EXCLUDED.payment_preference,updated_at=now() RETURNING time_zone,show_read_notifications,payment_preference''',
        (user['user_id'], values.time_zone, values.show_read_notifications, values.payment_preference)).fetchone()


class SavedAddress(Address):
    label: str = Field(default='Home', min_length=1, max_length=80)
    is_default: bool = False


@router.get('/me/addresses')
def addresses(limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0), user=Depends(principal), conn=Depends(connection, scope='function')):
    return conn.execute('SELECT * FROM marketplace.addresses WHERE user_id=%s AND NOT archived ORDER BY is_default DESC,updated_at DESC,id LIMIT %s OFFSET %s', (user['user_id'], limit, offset)).fetchall()


def write_address(conn, user, aid, values, create=False):
    buyer_lock(conn, user)
    if not create and not conn.execute('SELECT 1 FROM marketplace.addresses WHERE id=%s AND user_id=%s AND NOT archived', (aid, user['user_id'])).fetchone():
        raise HTTPException(404, 'Address not found.')
    if values.is_default:
        conn.execute('UPDATE marketplace.addresses SET is_default=false WHERE user_id=%s AND is_default', (user['user_id'],))
    return conn.execute('''INSERT INTO marketplace.addresses(id,user_id,label,name,address,area,phone,is_default) VALUES(%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT(id) DO UPDATE SET label=EXCLUDED.label,name=EXCLUDED.name,address=EXCLUDED.address,area=EXCLUDED.area,
        phone=EXCLUDED.phone,is_default=EXCLUDED.is_default,updated_at=now() RETURNING *''',
        (aid, user['user_id'], values.label, values.name, values.address, values.area, values.phone, values.is_default)).fetchone()


@router.post('/me/addresses')
def add_address(values: SavedAddress, user=Depends(principal), conn=Depends(connection, scope='function')):
    return write_address(conn, user, uuid4(), values, True)


@router.patch('/me/addresses/{aid}')
def edit_address(aid: UUID, values: SavedAddress, user=Depends(principal), conn=Depends(connection, scope='function')):
    return write_address(conn, user, aid, values)


@router.post('/me/addresses/{aid}/archive')
def archive_address(aid: UUID, user=Depends(principal), conn=Depends(connection, scope='function')):
    buyer_lock(conn, user)
    if not conn.execute('UPDATE marketplace.addresses SET archived=true,is_default=false WHERE id=%s AND user_id=%s RETURNING id', (aid, user['user_id'])).fetchone():
        raise HTTPException(404, 'Address not found.')
    return {'ok': True}


@router.get('/me/saved-products')
async def saved(request: Request, limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0), user=Depends(principal), conn=Depends(connection, scope='function')):
    from .products import media
    rows = conn.execute('''SELECT s.product_id,p.name,p.price,p.images,p.status='published' AND p.stock>0 AS available
        FROM marketplace.saved_products s JOIN marketplace.products p ON p.id=s.product_id
        WHERE s.user_id=%s ORDER BY s.created_at DESC,s.product_id LIMIT %s OFFSET %s''',(user['user_id'],limit,offset)).fetchall()
    keys=list(dict.fromkeys(k for r in rows if r['available'] for k in r['images']))
    urls=await media(request,'/media/resolve',keys) if keys else {}
    return [{'product_id':r['product_id'],'name':r['name'] if r['available'] else 'Listing unavailable',
             'price':str(r['price']) if r['available'] else None,'available':r['available'],
             'image':urls.get(r['images'][0],'') if r['available'] and r['images'] else ''} for r in rows]


class Saved(Input):
    saved: bool


@router.post('/me/saved-products/{pid}')
def save_product(pid: UUID, values: Saved, user=Depends(principal), conn=Depends(connection, scope='function')):
    if values.saved:
        if not conn.execute("SELECT 1 FROM marketplace.products WHERE id=%s AND status='published'", (pid,)).fetchone():
            raise HTTPException(404, 'Product not found.')
        conn.execute('INSERT INTO marketplace.saved_products(user_id,product_id) VALUES(%s,%s) ON CONFLICT DO NOTHING', (user['user_id'], pid))
    else:
        conn.execute('DELETE FROM marketplace.saved_products WHERE user_id=%s AND product_id=%s', (user['user_id'], pid))
    return {'saved': values.saved}


class Business(Input):
    business_name: str = Field(min_length=2, max_length=160)
    address: str = Field(min_length=1, max_length=500)
    description: str | None = Field(default=None, max_length=2000)
    shop_name: str = Field(default='', max_length=160)
    shop_address: str = Field(default='', max_length=500)
    bank_name: str | None = Field(default=None,max_length=160)
    account_holder: str | None = Field(default=None,max_length=160)
    identity_declared: bool | None = None
    accept_terms: Literal[True] | None = None


@router.patch('/seller/profile')
def business(values: Business, user=Depends(seller), conn=Depends(connection, scope='function')):
    conn.execute('UPDATE marketplace.profiles SET business_name=%s WHERE user_id=%s', (values.business_name, user['user_id']))
    row = conn.execute('''UPDATE marketplace.seller_applications SET business_name=%s,address=%s,description=COALESCE(%s,description),shop_name=%s,shop_address=%s,
        bank_name=COALESCE(%s,bank_name),account_holder=COALESCE(%s,account_holder),identity_declared=COALESCE(%s,identity_declared),
        terms_accepted_at=CASE WHEN %s THEN COALESCE(terms_accepted_at,clock_timestamp()) ELSE terms_accepted_at END,updated_at=now() WHERE user_id=%s RETURNING *''',
                       (values.business_name, values.address, values.description, values.shop_name, values.shop_address,
                        values.bank_name, values.account_holder,values.identity_declared,values.accept_terms or False,user['user_id'])).fetchone()
    event(conn, user['user_id'], 'seller_profile_updated', row['id'])
    return row


class PlatformSettings(Input):
    auction_creation_enabled: bool
    bidding_enabled: bool
    messaging_enabled: bool
    maintenance_mode: bool


@router.get('/admin/settings')
def settings(user=Depends(admin), conn=Depends(connection, scope='function')):
    return conn.execute('SELECT * FROM marketplace.platform_settings WHERE id=true').fetchone()


@router.post('/admin/settings')
def save_settings(values: PlatformSettings, user=Depends(admin), conn=Depends(connection, scope='function')):
    row = conn.execute('UPDATE marketplace.platform_settings SET auction_creation_enabled=%s,bidding_enabled=%s,messaging_enabled=%s,maintenance_mode=%s,updated_at=now() WHERE id=true RETURNING *',
                       (values.auction_creation_enabled, values.bidding_enabled, values.messaging_enabled, values.maintenance_mode)).fetchone()
    event(conn, user['user_id'], 'platform_settings_updated', 'settings')
    return row


class Restriction(Input):
    blocked: bool
    reason: str = Field(min_length=1, max_length=1000)


@router.post('/admin/users/{uid}/restriction')
def restrict(uid: str, values: Restriction, user=Depends(admin), conn=Depends(connection, scope='function')):
    if uid == user['user_id'] or conn.execute('SELECT 1 FROM marketplace.role_assignments WHERE user_id=%s', (uid,)).fetchone():
        raise HTTPException(403, 'Administrator accounts cannot be restricted here.')
    if not conn.execute('SELECT 1 FROM marketplace.profiles WHERE user_id=%s', (uid,)).fetchone():
        raise HTTPException(404, 'Account not found.')
    row = conn.execute('''INSERT INTO marketplace.account_restrictions(user_id,blocked,reason,updated_by) VALUES(%s,%s,%s,%s)
        ON CONFLICT(user_id) DO UPDATE SET blocked=EXCLUDED.blocked,reason=EXCLUDED.reason,updated_by=EXCLUDED.updated_by,updated_at=now() RETURNING *''',
        (uid, values.blocked, values.reason, user['user_id'])).fetchone()
    event(conn, user['user_id'], 'account_restriction_updated', uid, uid)
    return row


# Responses deliberately omit participant contact/profile fields, including for admins.
# Redact phone-like numeric runs in stored text and again on reads of older text.
def redact(body):
    return re.sub(r'(?<!\w)\+?\d(?:[\s().-]*\d){6,}(?!\w)', '[contact removed]', body)


class Conversation(Input):
    product_id: UUID | None = None
    order_id: UUID | None = None
    seller_id: str | None = Field(default=None, max_length=200)

    @model_validator(mode='after')
    def target(self):
        if bool(self.product_id) == bool(self.order_id):
            raise ValueError('Choose one product or order')
        if self.order_id and not self.seller_id:
            raise ValueError('Choose the order seller')
        return self


CONVERSATION_SELECT = '''SELECT c.*,buyer.name AS customer_name,owner.name AS seller_name,
    COALESCE(p.name,'Order conversation') AS subject,
    (a.status='approved' AND NOT COALESCE(restriction.blocked,false)) AS seller_available,
    latest.body AS last_message,latest.created_at AS last_message_at
    FROM marketplace.conversations c
    JOIN marketplace.profiles buyer ON buyer.user_id=c.customer_id
    JOIN marketplace.profiles owner ON owner.user_id=c.seller_id
    LEFT JOIN marketplace.products p ON p.id=c.product_id
    LEFT JOIN marketplace.seller_applications a ON a.user_id=c.seller_id
    LEFT JOIN marketplace.account_restrictions restriction ON restriction.user_id=c.seller_id
    LEFT JOIN LATERAL (SELECT body,created_at FROM marketplace.messages WHERE conversation_id=c.id
        ORDER BY created_at DESC,id DESC LIMIT 1) latest ON true'''


def conversation_view(row,user):
    return {**row,'customer_name':redact(row['customer_name']),'seller_name':redact(row['seller_name']),
        'counterparty_name':redact(row['seller_name'] if row['customer_id']==user['user_id'] else row['customer_name']),
        'subject':redact(row['subject']), 'last_message':redact(row['last_message']) if row['last_message'] else None,
        'seller_available':bool(row['seller_available'])}


def require_message_seller(conn,sid):
    if not conn.execute('''SELECT 1 FROM marketplace.seller_applications a WHERE a.user_id=%s AND a.status='approved'
        AND NOT EXISTS(SELECT 1 FROM marketplace.account_restrictions r WHERE r.user_id=a.user_id AND r.blocked)''',(sid,)).fetchone():
        raise HTTPException(409,'This seller is not currently available for messages. The seller must be approved and unrestricted.')


@router.post('/conversations')
def create_conversation(values: Conversation, user=Depends(principal), conn=Depends(connection, scope='function')):
    setting(conn, 'messaging_enabled')
    buyer_lock(conn, user)
    if values.product_id:
        product = conn.execute("SELECT seller_id FROM marketplace.products WHERE id=%s AND status='published'", (values.product_id,)).fetchone()
        if not product:
            raise HTTPException(404, 'Product not found.')
        sid = product['seller_id']
    else:
        find_order(conn, values.order_id, user, 'customer')
        sid = values.seller_id
        if not conn.execute('SELECT 1 FROM marketplace.order_sellers WHERE order_id=%s AND seller_id=%s', (values.order_id, sid)).fetchone():
            raise HTTPException(404, 'Order seller not found.')
    if sid == user['user_id']:
        raise HTTPException(422, 'You cannot enquire about your own listing.')
    require_message_seller(conn,sid)
    row = conn.execute('''SELECT * FROM marketplace.conversations WHERE customer_id=%s AND seller_id=%s
        AND product_id IS NOT DISTINCT FROM %s AND order_id IS NOT DISTINCT FROM %s''', (user['user_id'], sid, values.product_id, values.order_id)).fetchone()
    if not row:
        row=conn.execute('INSERT INTO marketplace.conversations(id,customer_id,seller_id,product_id,order_id) VALUES(%s,%s,%s,%s,%s) RETURNING *',
                         (uuid4(), user['user_id'], sid, values.product_id, values.order_id)).fetchone()
    return conversation_view(conn.execute(CONVERSATION_SELECT+' WHERE c.id=%s',(row['id'],)).fetchone(),user)


def participant(conn, cid, user, monitor=False):
    row = conn.execute('SELECT * FROM marketplace.conversations WHERE id=%s', (cid,)).fetchone()
    if not row or (not monitor and user['user_id'] not in (row['customer_id'], row['seller_id'])):
        raise HTTPException(404, 'Conversation not found.')
    if not monitor and user['user_id'] == row['seller_id'] and user['seller_status'] != 'approved':
        raise HTTPException(403, 'Approved seller access required.')
    return row


@router.get('/conversations')
def conversations(limit: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0), user=Depends(principal), conn=Depends(connection, scope='function')):
    rows=conn.execute(CONVERSATION_SELECT+''' WHERE c.customer_id=%s OR (c.seller_id=%s AND %s)
        ORDER BY c.updated_at DESC,c.id LIMIT %s OFFSET %s''', (user['user_id'], user['user_id'], user['seller_status'] == 'approved', limit, offset)).fetchall()
    return [conversation_view(r,user) for r in rows]


def message_rows(conn, cid, limit, offset):
    rows = conn.execute('SELECT id,sender_id,body,created_at FROM marketplace.messages WHERE conversation_id=%s ORDER BY created_at DESC,id DESC LIMIT %s OFFSET %s', (cid, limit, offset)).fetchall()
    return [{**r, 'body': redact(r['body'])} for r in rows]


@router.get('/conversations/{cid}')
def conversation_detail(cid:UUID,user=Depends(principal),conn=Depends(connection,scope='function')):
    participant(conn,cid,user)
    return conversation_view(conn.execute(CONVERSATION_SELECT+' WHERE c.id=%s',(cid,)).fetchone(),user)


@router.get('/conversations/{cid}/messages')
def messages(cid: UUID, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0), user=Depends(principal), conn=Depends(connection, scope='function')):
    participant(conn, cid, user)
    return [{**m,'own':m['sender_id']==user['user_id']} for m in message_rows(conn, cid, limit, offset)]


class Message(Input):
    body: str = Field(min_length=1, max_length=4000)
    submission_key: UUID


@router.post('/conversations/{cid}/messages')
def send(cid: UUID, values: Message, user=Depends(principal), conn=Depends(connection, scope='function')):
    setting(conn, 'messaging_enabled')
    row = participant(conn, cid, user)
    require_message_seller(conn,row['seller_id'])
    msg = conn.execute('''INSERT INTO marketplace.messages(id,conversation_id,sender_id,body,submission_key) VALUES(%s,%s,%s,%s,%s)
        ON CONFLICT(conversation_id,sender_id,submission_key) DO NOTHING RETURNING id,sender_id,body,created_at''',
        (uuid4(), cid, user['user_id'], redact(values.body), values.submission_key)).fetchone()
    if not msg:
        msg = conn.execute('SELECT id,sender_id,body,created_at FROM marketplace.messages WHERE conversation_id=%s AND sender_id=%s AND submission_key=%s', (cid, user['user_id'], values.submission_key)).fetchone()
        if msg['body'] != redact(values.body):
            raise HTTPException(409, 'Submission key already used for another message.')
    else:
        conn.execute('UPDATE marketplace.conversations SET updated_at=now() WHERE id=%s', (cid,))
        event(conn, user['user_id'], 'new_message', cid, row['seller_id'] if user['user_id'] == row['customer_id'] else row['customer_id'], {'conversation_id': str(cid)})
    return {**msg, 'body': redact(msg['body'])}


@router.get('/admin/conversations')
async def monitor(request: Request, limit: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0), q: str = Query('', max_length=200), user=Depends(admin), conn=Depends(connection, scope='function')):
    rows=conn.execute('''SELECT c.*,buyer.name AS customer_name,owner.name AS seller_name,
        buyer.role AS customer_role,owner.role AS seller_role,
        buyer.photo AS customer_photo_key,owner.photo AS seller_photo_key,
        COALESCE(p.name,'Order conversation') AS subject,
        (a.status='approved' AND NOT COALESCE(restriction.blocked,false)) AS seller_available,
        latest.body AS last_message,latest.created_at AS last_message_at
        FROM marketplace.conversations c
        JOIN marketplace.profiles buyer ON buyer.user_id=c.customer_id
        JOIN marketplace.profiles owner ON owner.user_id=c.seller_id
        LEFT JOIN marketplace.products p ON p.id=c.product_id
        LEFT JOIN marketplace.seller_applications a ON a.user_id=c.seller_id
        LEFT JOIN marketplace.account_restrictions restriction ON restriction.user_id=c.seller_id
        LEFT JOIN LATERAL (SELECT body,created_at FROM marketplace.messages WHERE conversation_id=c.id
            ORDER BY created_at DESC,id DESC LIMIT 1) latest ON true
        WHERE (%s='' OR strpos(lower(COALESCE(buyer.name,'') || ' ' || COALESCE(owner.name,'') || ' ' || COALESCE(p.name,'Order conversation')),lower(%s))>0
            OR EXISTS(SELECT 1 FROM marketplace.messages searched WHERE searched.conversation_id=c.id AND strpos(lower(searched.body),lower(%s))>0))
        ORDER BY c.updated_at DESC,c.id LIMIT %s OFFSET %s''',(q.strip(),q.strip(),q.strip(),limit,offset)).fetchall()
    from .products import media
    keys=list(dict.fromkeys(key for row in rows for key in (row['customer_photo_key'],row['seller_photo_key']) if key))
    try:
        photos=await media(request,'/media/resolve',keys) if keys else {}
    except HTTPException:
        # Avatar storage outages must not hide the conversation records.
        photos={}
    return [{**conversation_view(row, user), 'counterparty_name': None,
        'customer_role':row['customer_role'],'seller_role':row['seller_role'],
        'customer_photo':photos.get(row['customer_photo_key'],'') if row['customer_photo_key'] else '',
        'seller_photo':photos.get(row['seller_photo_key'],'') if row['seller_photo_key'] else ''} for row in rows]


@router.get('/admin/conversations/{cid}/messages')
def monitor_messages(cid: UUID, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0), user=Depends(admin), conn=Depends(connection, scope='function')):
    participant(conn, cid, user, True)
    event(conn, user['user_id'], 'conversation_monitored', cid)
    return message_rows(conn, cid, limit, offset)


class Dispute(Input):
    seller_id: str = Field(min_length=1, max_length=200)
    reason: str = Field(min_length=5, max_length=4000)


@router.post('/orders/{oid}/disputes')
def open_dispute(oid: UUID, values: Dispute, user=Depends(principal), conn=Depends(connection, scope='function')):
    find_order(conn, oid, user, 'customer', True)
    if not conn.execute('SELECT 1 FROM marketplace.order_sellers WHERE order_id=%s AND seller_id=%s', (oid, values.seller_id)).fetchone():
        raise HTTPException(404, 'Order seller not found.')
    row = conn.execute('''INSERT INTO marketplace.disputes(id,order_id,customer_id,seller_id,reason) VALUES(%s,%s,%s,%s,%s)
        ON CONFLICT(order_id,seller_id) DO NOTHING RETURNING *''', (uuid4(), oid, user['user_id'], values.seller_id, redact(values.reason))).fetchone()
    if not row:
        return conn.execute('SELECT * FROM marketplace.disputes WHERE order_id=%s AND seller_id=%s', (oid, values.seller_id)).fetchone()
    event(conn, user['user_id'], 'dispute_opened', row['id'], values.seller_id, {'order_id': str(oid)})
    event(conn, user['user_id'], 'dispute_opened', row['id'])
    return row


def dispute_list(conn, where, params, limit, offset):
    return conn.execute('SELECT * FROM marketplace.disputes WHERE '+where+' ORDER BY updated_at DESC,id LIMIT %s OFFSET %s', [*params, limit, offset]).fetchall()


@router.get('/me/disputes')
def my_disputes(limit: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0), user=Depends(principal), conn=Depends(connection, scope='function')):
    return dispute_list(conn, 'customer_id=%s', [user['user_id']], limit, offset)


@router.get('/seller/disputes')
def seller_disputes(limit: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0), user=Depends(seller), conn=Depends(connection, scope='function')):
    return dispute_list(conn, 'seller_id=%s', [user['user_id']], limit, offset)


@router.get('/admin/disputes')
def admin_disputes(limit: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0), user=Depends(admin), conn=Depends(connection, scope='function')):
    return dispute_list(conn, 'true', [], limit, offset)


class Response(Input):
    response: str = Field(min_length=5, max_length=4000)


@router.post('/seller/disputes/{did}/respond')
def respond(did: UUID, values: Response, user=Depends(seller), conn=Depends(connection, scope='function')):
    row = conn.execute('SELECT * FROM marketplace.disputes WHERE id=%s AND seller_id=%s FOR UPDATE', (did, user['user_id'])).fetchone()
    if not row:
        raise HTTPException(404, 'Dispute not found.')
    if row['status'] not in ('open', 'responded'):
        raise HTTPException(409, 'This dispute is already reviewed.')
    if row['status']=='responded' and row['response']==redact(values.response):
        return row
    row = conn.execute("UPDATE marketplace.disputes SET response=%s,status='responded',updated_at=now() WHERE id=%s RETURNING *", (redact(values.response), did)).fetchone()
    event(conn, user['user_id'], 'dispute_response', did, row['customer_id'])
    return row


class Resolution(Input):
    status: Literal['resolved', 'rejected']
    resolution: str = Field(min_length=5, max_length=4000)


@router.post('/admin/disputes/{did}/resolve')
def resolve(did: UUID, values: Resolution, user=Depends(admin), conn=Depends(connection, scope='function')):
    row = conn.execute('SELECT * FROM marketplace.disputes WHERE id=%s FOR UPDATE', (did,)).fetchone()
    if not row:
        raise HTTPException(404, 'Dispute not found.')
    if row['status'] in ('resolved', 'rejected'):
        raise HTTPException(409, 'This dispute is already reviewed.')
    row = conn.execute('UPDATE marketplace.disputes SET status=%s,resolution=%s,reviewed_by=%s,updated_at=now() WHERE id=%s RETURNING *',
                       (values.status, redact(values.resolution), user['user_id'], did)).fetchone()
    for uid in (row['customer_id'], row['seller_id']):
        event(conn, user['user_id'], 'dispute_'+values.status, did, uid)
    return row


def report(conn, sid=None):
    row = conn.execute('''SELECT count(*) AS order_groups,COALESCE(sum(subtotal) FILTER(WHERE status='pending_payment'),0) AS unpaid_product_total,
        COALESCE(sum(commission) FILTER(WHERE status='pending_payment'),0) AS pending_commission,
        COALESCE(sum(seller_earnings) FILTER(WHERE status='pending_payment'),0) AS pending_earnings,
        count(*) FILTER(WHERE status='cancelled') AS cancelled_groups FROM marketplace.order_sellers'''+(' WHERE seller_id=%s' if sid else ''), (sid,) if sid else ()).fetchone()
    paid = conn.execute("""SELECT COALESCE(sum(os.subtotal),0) AS paid_revenue,
        COALESCE(sum(os.commission),0) AS paid_commission,
        COALESCE(sum(os.delivery_fee-os.delivery_discount),0) AS paid_delivery_fees
        FROM marketplace.order_sellers os JOIN marketplace.orders o ON o.id=os.order_id
        WHERE o.payment_status='paid' AND o.status!='cancelled' AND os.status!='cancelled'"""
        + (' AND os.seller_id=%s' if sid else ''), (sid,) if sid else ()).fetchone()
    counts=conn.execute("SELECT count(*) AS products FROM marketplace.products WHERE status!='archived'"+(' AND seller_id=%s' if sid else ''),(sid,) if sid else ()).fetchone()
    active=conn.execute("SELECT count(*) AS active_auctions FROM marketplace.auctions WHERE status='published' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp()"+(' AND seller_id=%s' if sid else ''),(sid,) if sid else ()).fetchone()
    order_counts=conn.execute("SELECT count(*) FILTER (WHERE payment_status='paid') AS paid_orders, count(*) FILTER (WHERE status='shipped') AS shipped_orders FROM marketplace.orders"+(' WHERE EXISTS (SELECT 1 FROM marketplace.order_sellers os WHERE os.order_id=orders.id AND os.seller_id=%s)' if sid else ''),(sid,) if sid else ()).fetchone()
    dispute_count=conn.execute("SELECT count(*) AS open_disputes FROM marketplace.disputes WHERE status IN ('open','responded')"+(' AND seller_id=%s' if sid else ''),(sid,) if sid else ()).fetchone()
    payouts = conn.execute("SELECT COALESCE(sum(amount) FILTER (WHERE status='completed'),0) AS completed_payouts FROM marketplace.monime_payouts").fetchone()
    return {**{k: str(v) for k, v in row.items()},**counts,**active,**{k: str(v) for k,v in order_counts.items()},**{k: str(v) for k,v in dispute_count.items()}, **{k: format(v, '.2f') for k, v in paid.items()}, 'payouts': format(payouts['completed_payouts'], '.2f'), 'payments_integrated': True}


@router.get('/seller/reports')
def seller_report(user=Depends(seller), conn=Depends(connection, scope='function')):
    result = report(conn, user['user_id'])
    paid_groups = conn.execute("""select count(*) as count from marketplace.order_sellers os
        join marketplace.orders o on o.id=os.order_id
        where os.seller_id=%s and o.payment_status='paid' and o.status!='cancelled' and os.status!='cancelled'""", (user['user_id'],)).fetchone()['count']
    result['order_groups'] = str(paid_groups)
    result['unpaid_product_total'] = '0.00'
    result['pending_commission'] = '0.00'
    result['pending_earnings'] = '0.00'
    return result


@router.get('/admin/reports')
def admin_report(user=Depends(admin), conn=Depends(connection, scope='function')):
    return report(conn)
