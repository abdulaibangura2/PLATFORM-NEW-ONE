"""Database-clock bidding and autonomous, transactionally serialized closing."""
import hashlib
from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import Field, field_validator, model_validator
from psycopg.types.json import Jsonb
from .auth import principal, seller, admin
from .db import connection
from .models import Input
from .products import SELECT, media
from .platform import event, setting
from .commerce import Address, PlaceOrder, buyer_lock, calculate, customer_breakdown, order_view, money

router = APIRouter()


class AuctionInput(Input):
    product_id: UUID
    starting_price: Decimal = Field(gt=0, max_digits=16, decimal_places=2)
    increment: Decimal = Field(gt=0, max_digits=16, decimal_places=2)
    starts_at: datetime
    ends_at: datetime
    submission_key: UUID
    start_now: bool = False

    @field_validator('starts_at', 'ends_at')
    @classmethod
    def aware(cls, value):
        if value.tzinfo is None:
            raise ValueError('Include the time zone')
        return value

    @model_validator(mode='after')
    def schedule(self):
        if not self.start_now and self.ends_at <= self.starts_at:
            raise ValueError('End must follow start')
        return self


def close_one(conn, row):
    # Caller holds this auction's lock; bid writers hold the very same lock.
    if row['status'] not in ('published', 'hidden'):
        return row
    top = conn.execute('SELECT bidder_id,amount FROM marketplace.auction_bids WHERE auction_id=%s ORDER BY amount DESC,created_at,id LIMIT 1', (row['id'],)).fetchone()
    row = conn.execute("UPDATE marketplace.auctions SET status='closed',winner_id=%s,winning_amount=%s,closed_at=clock_timestamp() WHERE id=%s RETURNING *",
                       (top['bidder_id'] if top else None, top['amount'] if top else None, row['id'])).fetchone()
    if not top and not row['stock_released']:
        conn.execute('UPDATE marketplace.products SET stock=stock+1,updated_at=now() WHERE id=%s', (row['product_id'],))
        conn.execute('UPDATE marketplace.auctions SET stock_released=true WHERE id=%s', (row['id'],))
    if top:
        event(conn, row['seller_id'], 'auction_won', row['id'], top['bidder_id'], {'auction_id':str(row['id'])})
    event(conn, row['seller_id'], 'auction_closed', row['id'], row['seller_id'], {'auction_id':str(row['id'])})
    return row


def close_due(pool):
    # SKIP LOCKED allows multiple API workers, each closing one auction per transaction.
    for _ in range(100):
        with pool.connection() as conn:
            row = conn.execute("SELECT * FROM marketplace.auctions WHERE status IN ('published','hidden') AND ends_at<=clock_timestamp() ORDER BY ends_at,id LIMIT 1 FOR UPDATE SKIP LOCKED").fetchone()
            if not row:
                return
            close_one(conn, row)


def get_locked(conn, aid):
    row = conn.execute('SELECT * FROM marketplace.auctions WHERE id=%s FOR UPDATE', (aid,)).fetchone()
    if not row:
        raise HTTPException(404, 'Auction not found.')
    return row


@router.post('/seller/auctions', status_code=201)
def create(values: AuctionInput, user=Depends(seller), conn=Depends(connection, scope='function')):
    setting(conn, 'auction_creation_enabled')
    buyer_lock(conn, user)
    existing = conn.execute('SELECT * FROM marketplace.auctions WHERE seller_id=%s AND submission_key=%s', (user['user_id'], values.submission_key)).fetchone()
    if existing:
        compared = ('product_id','starting_price','increment','ends_at') if values.start_now else ('product_id','starting_price','increment','starts_at','ends_at')
        if any(existing[k] != getattr(values, k) for k in compared):
            raise HTTPException(409, 'Submission key already used for another auction.')
        return existing
    now = conn.execute('SELECT clock_timestamp() AS now').fetchone()['now']
    starts_at = now if values.start_now else values.starts_at
    if not values.start_now and starts_at <= now:
        raise HTTPException(422, 'Choose a future start time.')
    if values.ends_at <= starts_at:
        raise HTTPException(422, 'End must follow the auction start time.')
    p = conn.execute(SELECT+' WHERE p.id=%s AND p.seller_id=%s FOR UPDATE OF p', (values.product_id, user['user_id'])).fetchone()
    if not p or p['status'] != 'published' or p['stock'] < 1:
        raise HTTPException(409, 'Choose an available published product that you own.')
    snapshot = {k: p[k] for k in ('name','description','category','condition','location','images','seller_name','listing_type')}
    snapshot['delivery_fee'] = str(p['delivery_fee'])
    conn.execute('UPDATE marketplace.products SET stock=stock-1,updated_at=now() WHERE id=%s', (p['id'],))
    row = conn.execute('''INSERT INTO marketplace.auctions(id,seller_id,product_id,product_snapshot,starting_price,increment,starts_at,ends_at,submission_key)
        VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
        (uuid4(),user['user_id'],p['id'],Jsonb(snapshot),values.starting_price,values.increment,starts_at,values.ends_at,values.submission_key)).fetchone()
    event(conn, user['user_id'], 'auction_created', row['id'], target={'auction_id':str(row['id']), 'product_name':p['name']})
    return row


async def public_rows(request, conn, rows, user):
    keys = list(dict.fromkeys(k for r in rows for k in r['product_snapshot']['images']))
    urls = await media(request, '/media/resolve', keys) if keys else {}
    result = []
    now = conn.execute('SELECT clock_timestamp() AS now').fetchone()['now']
    stats_by_id={s['auction_id']:s for s in conn.execute('SELECT auction_id,count(*) AS count,max(amount) AS current FROM marketplace.auction_bids WHERE auction_id=ANY(%s::uuid[]) GROUP BY auction_id',([r['id'] for r in rows],)).fetchall()} if rows else {}
    for r in rows:
        stats = stats_by_id.get(r['id'],{'count':0,'current':None})
        snap = r['product_snapshot']
        result.append({**{k:r[k] for k in ('id','product_id','seller_id','starts_at','ends_at','status')},
            'name':snap['name'],'image':urls.get(snap['images'][0], '') if snap['images'] else '',
            'starting_price':str(r['starting_price']),'increment':str(r['increment']),
            'current_bid':str(stats['current'] or r['starting_price']), 'bid_count':stats['count'],
            'minimum_bid':str(stats['current']+r['increment'] if stats['count'] else r['starting_price']),
            'is_winner':r['winner_id']==user['user_id'], 'winner_order_id':r['winner_order_id'] if r['winner_id']==user['user_id'] else None,
            'is_seller':r['seller_id']==user['user_id'],
            'is_scheduled':r['status']=='published' and r['starts_at']>now,
            'can_bid':r['status']=='published' and r['starts_at']<=now<r['ends_at'] and r['seller_id']!=user['user_id'],
            'server_time':now})
    return result


@router.get('/auctions')
async def auctions(request: Request, limit: int = Query(24,ge=1,le=100), offset:int=Query(0,ge=0), user=Depends(principal),conn=Depends(connection,scope='function')):
    rows=conn.execute("SELECT * FROM marketplace.auctions WHERE deleted_at IS NULL AND status='published' AND ends_at>clock_timestamp() ORDER BY created_at DESC,id LIMIT %s OFFSET %s",(limit,offset)).fetchall()
    return {'items':await public_rows(request,conn,rows,user)}


@router.get('/seller/auctions')
async def owned(request: Request,limit:int=Query(24,ge=1,le=100),offset:int=Query(0,ge=0),user=Depends(seller),conn=Depends(connection,scope='function')):
    rows=conn.execute('SELECT * FROM marketplace.auctions WHERE deleted_at IS NULL AND seller_id=%s ORDER BY created_at DESC,id LIMIT %s OFFSET %s',(user['user_id'],limit,offset)).fetchall()
    return {'items':await public_rows(request,conn,rows,user)}


@router.post('/seller/auctions/{aid}/start-now')
def start_now(aid:UUID,user=Depends(seller),conn=Depends(connection,scope='function')):
    row=conn.execute('SELECT * FROM marketplace.auctions WHERE id=%s AND seller_id=%s FOR UPDATE',(aid,user['user_id'])).fetchone()
    if not row:
        raise HTTPException(404,'Auction not found.')
    now=conn.execute('SELECT clock_timestamp() AS now').fetchone()['now']
    if row['status']!='published' or row['ends_at']<=now or row['starts_at']<=now:
        raise HTTPException(409,'Only a scheduled auction can be started now.')
    if conn.execute('SELECT 1 FROM marketplace.auction_bids WHERE auction_id=%s LIMIT 1',(aid,)).fetchone():
        raise HTTPException(409,'An auction with bids cannot have its start time changed.')
    updated=conn.execute('UPDATE marketplace.auctions SET starts_at=%s WHERE id=%s RETURNING starts_at,ends_at',(now,aid)).fetchone()
    event(conn,user['user_id'],'auction_started',aid)
    return updated


@router.get('/admin/auctions')
async def all_auctions(request:Request,limit:int=Query(24,ge=1,le=100),offset:int=Query(0,ge=0),user=Depends(admin),conn=Depends(connection,scope='function')):
    rows=conn.execute('SELECT * FROM marketplace.auctions WHERE deleted_at IS NULL ORDER BY created_at DESC,id LIMIT %s OFFSET %s',(limit,offset)).fetchall()
    return {'items':await public_rows(request,conn,rows,user)}


@router.delete('/admin/auctions/{aid}')
def delete_ended(aid:UUID,user=Depends(admin),conn=Depends(connection,scope='function')):
    row=get_locked(conn,aid)
    if row.get('deleted_at'):
        return {'ok':True}
    now=conn.execute('SELECT clock_timestamp() AS now').fetchone()['now']
    if row['status'] not in ('published','hidden','closed') or row['ends_at']>now:
        raise HTTPException(409,'Only ended auctions can be deleted.')
    if row['status']!='closed':
        row=close_one(conn,row)
    conn.execute('UPDATE marketplace.auctions SET deleted_at=clock_timestamp() WHERE id=%s',(aid,))
    event(conn,user['user_id'],'auction_deleted',aid,target={'auction_id':str(aid)})
    return {'ok':True}


@router.get('/me/bids')
def my_bids(limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0),user=Depends(principal),conn=Depends(connection,scope='function')):
    return conn.execute('''SELECT b.id,b.auction_id,b.amount,b.created_at,a.product_snapshot->>'name' AS name,
        a.status,a.winner_id=%s AS is_winner,a.winner_order_id FROM marketplace.auction_bids b JOIN marketplace.auctions a ON a.id=b.auction_id
        WHERE b.bidder_id=%s ORDER BY b.created_at DESC,b.id LIMIT %s OFFSET %s''',(user['user_id'],user['user_id'],limit,offset)).fetchall()


@router.get('/auctions/{aid}')
async def auction(aid:UUID,request:Request,user=Depends(principal),conn=Depends(connection,scope='function')):
    row=conn.execute("SELECT * FROM marketplace.auctions WHERE id=%s AND status IN ('published','closed')",(aid,)).fetchone()
    if not row:
        raise HTTPException(404,'Auction not found.')
    return (await public_rows(request,conn,[row],user))[0]


@router.get('/auctions/{aid}/bids')
async def history(aid:UUID,request:Request,limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0),user=Depends(principal),conn=Depends(connection,scope='function')):
    if not conn.execute("SELECT 1 FROM marketplace.auctions WHERE id=%s AND status IN ('published','closed')",(aid,)).fetchone():
        raise HTTPException(404,'Auction not found.')
    rows=conn.execute('''SELECT b.id,b.amount,b.created_at,b.bidder_id=%s AS own,
        COALESCE(NULLIF(trim(p.name),''),'Bidder') AS name,p.photo AS photo_key
        FROM marketplace.auction_bids b LEFT JOIN marketplace.profiles p ON p.user_id=b.bidder_id
        WHERE b.auction_id=%s ORDER BY b.amount DESC,b.created_at,b.id LIMIT %s OFFSET %s''',(user['user_id'],aid,limit,offset)).fetchall()
    keys=list(dict.fromkeys(r['photo_key'] for r in rows if r['photo_key']))
    try:
        photos=await media(request,'/media/resolve',keys) if keys else {}
    except HTTPException:
        photos={}
    return [{**{k:v for k,v in r.items() if k!='photo_key'},'avatar':photos.get(r['photo_key'],'')} for r in rows]


class BidInput(Input):
    amount:Decimal=Field(gt=0,max_digits=16,decimal_places=2)
    submission_key:UUID


@router.post('/auctions/{aid}/bids')
def bid(aid:UUID,values:BidInput,user=Depends(principal),conn=Depends(connection,scope='function')):
    setting(conn,'bidding_enabled')
    row=get_locked(conn,aid)
    previous=conn.execute('SELECT id,amount FROM marketplace.auction_bids WHERE auction_id=%s AND bidder_id=%s AND submission_key=%s',(aid,user['user_id'],values.submission_key)).fetchone()
    if previous:
        if previous['amount']!=values.amount:
            raise HTTPException(409,'Submission key already used for a different bid.')
        return previous
    now=conn.execute('SELECT clock_timestamp() AS now').fetchone()['now']
    if row['seller_id']==user['user_id']:
        raise HTTPException(403,'You cannot bid on your own auction.')
    if row['status']!='published' or not row['starts_at']<=now<row['ends_at']:
        raise HTTPException(409,'Bidding is not open for this auction.')
    top=conn.execute('SELECT max(amount) AS amount FROM marketplace.auction_bids WHERE auction_id=%s',(aid,)).fetchone()['amount']
    minimum=top+row['increment'] if top is not None else row['starting_price']
    if values.amount<minimum:
        raise HTTPException(409,f'Enter at least {minimum}. Refresh the current bid.')
    result=conn.execute('INSERT INTO marketplace.auction_bids(id,auction_id,bidder_id,amount,submission_key) VALUES(%s,%s,%s,%s,%s) RETURNING id,amount',
        (uuid4(),aid,user['user_id'],values.amount,values.submission_key)).fetchone()
    event(conn,user['user_id'],'auction_bid',aid,row['seller_id'],{'auction_id':str(aid)})
    return result


class Moderation(Input):
    status:Literal['published','hidden','cancelled']


@router.post('/admin/auctions/{aid}/status')
def moderate(aid:UUID,values:Moderation,user=Depends(admin),conn=Depends(connection,scope='function')):
    row=get_locked(conn,aid)
    if row['status'] in ('closed','cancelled'):
        raise HTTPException(409,'This auction has already finished.')
    if values.status=='cancelled':
        if conn.execute('SELECT 1 FROM marketplace.auction_bids WHERE auction_id=%s',(aid,)).fetchone():
            raise HTTPException(409,'An auction with bids can be hidden; bid cancellation policy is not configured.')
        if not row['stock_released']:
            conn.execute('UPDATE marketplace.products SET stock=stock+1,updated_at=now() WHERE id=%s',(row['product_id'],))
        conn.execute('UPDATE marketplace.auctions SET stock_released=true WHERE id=%s',(aid,))
    conn.execute('UPDATE marketplace.auctions SET status=%s WHERE id=%s',(values.status,aid))
    event(conn,user['user_id'],'auction_'+values.status,aid,row['seller_id'])
    return {'ok':True}


@router.post('/auctions/{aid}/delivery-quote')
def winner_quote(aid:UUID,values:Address,user=Depends(principal),conn=Depends(connection,scope='function')):
    buyer_lock(conn,user)
    row=get_locked(conn,aid)
    if row['winner_id']!=user['user_id'] or row['status']!='closed' or row['winner_order_id']:
        raise HTTPException(409,'A new winner order is not available for this account.')
    snapshot,fingerprint=calculate(conn,user['user_id'],values,auction=row)
    qid=uuid4()
    conn.execute('INSERT INTO marketplace.delivery_quotes(id,customer_id,fingerprint,snapshot,auction_id) VALUES(%s,%s,%s,%s,%s)',(qid,user['user_id'],fingerprint,Jsonb(snapshot),aid))
    return {'quote_id':str(qid),'expires_in_seconds':600,**customer_breakdown(snapshot)}


@router.post('/auctions/{aid}/winner-order')
def winner_order(aid:UUID,values:PlaceOrder,user=Depends(principal),conn=Depends(connection,scope='function')):
    buyer_lock(conn,user)
    row=get_locked(conn,aid)
    if row['winner_id']!=user['user_id'] or row['status']!='closed':
        raise HTTPException(404,'Winner claim not found.')
    if row['winner_order_id']:
        order=conn.execute('SELECT * FROM marketplace.orders WHERE id=%s',(row['winner_order_id'],)).fetchone()
        return order_view(conn,order,'customer')
    quoted=conn.execute('SELECT *,expires_at>clock_timestamp() AS valid FROM marketplace.delivery_quotes WHERE id=%s AND customer_id=%s AND auction_id=%s FOR UPDATE',(values.quote_id,user['user_id'],aid)).fetchone()
    if not quoted or not quoted['valid']:
        raise HTTPException(409,'Request a fresh winner delivery quote.')
    snapshot,fingerprint=calculate(conn,user['user_id'],Address(**quoted['snapshot']['address']),auction=row)
    if fingerprint!=quoted['fingerprint']:
        raise HTTPException(409,'Delivery rules changed. Request a fresh quote.')
    if conn.execute('SELECT 1 FROM marketplace.orders WHERE customer_id=%s AND idempotency_key=%s',(user['user_id'],values.idempotency_key)).fetchone():
        raise HTTPException(409,'Submission key already used for another order.')
    oid=uuid4()
    order=conn.execute('''INSERT INTO marketplace.orders(id,customer_id,idempotency_key,quote_id,request_hash,address,subtotal,delivery_fee,delivery_discount,total,delivery_rule)
        VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
        (oid,user['user_id'],values.idempotency_key,values.quote_id,hashlib.sha256(str(values.quote_id).encode()).hexdigest(),Jsonb(snapshot['address']),snapshot['subtotal'],snapshot['delivery_fee'],snapshot['delivery_discount'],snapshot['total'],Jsonb(snapshot['delivery_rule']))).fetchone()
    g=snapshot['groups'][0]
    conn.execute('INSERT INTO marketplace.order_sellers(order_id,seller_id,seller_name,subtotal,delivery_fee,delivery_discount,commission,seller_earnings) VALUES(%s,%s,%s,%s,%s,%s,%s,%s)',
        (oid,g['seller_id'],g['seller_name'],g['subtotal'],g['delivery_fee'],g['delivery_discount'],g['commission'],g['seller_earnings']))
    item=g['items'][0]
    conn.execute('INSERT INTO marketplace.order_items(id,order_id,seller_id,product_id,product_snapshot,quantity,unit_price,subtotal) VALUES(%s,%s,%s,%s,%s,1,%s,%s)',
        (uuid4(),oid,g['seller_id'],row['product_id'],Jsonb(item['product']),item['unit_price'],item['subtotal']))
    conn.execute('UPDATE marketplace.auctions SET winner_order_id=%s WHERE id=%s',(oid,aid))
    event(conn,user['user_id'],'winner_order_created',oid,row['seller_id'],{'order_id':str(oid)})
    return order_view(conn,order,'customer')
