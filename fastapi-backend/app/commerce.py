"""Cart, configured address quotes, and marketplace orders.

All cart writes/order placements serialize on the buyer profile. Product locks
are taken in UUID order. An idempotency key is scoped to its buyer; a quote can
fund only one order. Cancellation locks the order, marks each restored line,
and returns stock in the same transaction. Monime checkout and settlement are
managed by payments.py.
"""
import hashlib
import json
import re
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import Field, StrictInt, field_validator, model_validator
from psycopg.types.json import Jsonb

from .auth import principal, seller, admin
from .db import connection
from .models import Input
from .events import event
from .products import SELECT, serialize
from .receipts import receipt_document

router = APIRouter()
ZERO = Decimal('0.00')


def money(value):
    return Decimal(value).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)


def normalized(value):
    return ' '.join(value.casefold().split())


class CartAdd(Input):
    product_id: UUID
    quantity: StrictInt = Field(default=1, ge=1, le=10000)


class CartQuantity(Input):
    quantity: StrictInt = Field(ge=0, le=10000)


class Address(Input):
    name: str = Field(min_length=2, max_length=160)
    address: str = Field(min_length=5, max_length=1000)
    area: str = Field(min_length=1, max_length=160)
    phone: str = Field(pattern=r'^\+?232[\s-]?\d{8}$')

    @field_validator('name', 'address', 'area')
    @classmethod
    def clean(cls, value):
        if '\x00' in value:
            raise ValueError('Invalid address')
        return value


class Zone(Input):
    name: str = Field(min_length=1, max_length=100)
    areas: list[str] = Field(min_length=1, max_length=200)
    fee: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    discount_eligible: bool

    @field_validator('areas')
    @classmethod
    def areas_valid(cls, areas):
        if any(not normalized(a) or len(a)>160 for a in areas):
            raise ValueError('Enter explicit supported area names')
        return [normalized(a) for a in areas]


class DeliveryPolicy(Input):
    active: bool
    charge_basis: Literal['seller','listing','order']
    product_fee_mode: Literal['replace','add']
    discount_percent: Decimal = Field(ge=0, le=100, max_digits=5, decimal_places=2)
    discount_min_quantity: StrictInt = Field(ge=2, le=10000)
    combine_sellers: bool
    eligible_categories: list[str] = Field(max_length=100)
    zones: list[Zone] = Field(min_length=1, max_length=100)

    @model_validator(mode='after')
    def unambiguous(self):
        areas = [area for zone in self.zones for area in zone.areas]
        if len(set(areas)) != len(areas):
            raise ValueError('Each supported area must belong to exactly one zone')
        if any(not c.strip() for c in self.eligible_categories):
            raise ValueError('Use category names, or an empty list for all categories')
        return self


class QuoteInput(Address):
    product_id: UUID | None = None


class PlaceOrder(Input):
    quote_id: UUID
    idempotency_key: UUID


class Transition(Input):
    status: Literal['cancelled','processing','shipped','delivered']


def buyer_lock(conn, user):
    conn.execute('SELECT user_id FROM marketplace.profiles WHERE user_id=%s FOR UPDATE', (user['user_id'],))


def cart_rows(conn, uid, lock=False):
    return conn.execute(SELECT.replace('SELECT p.*,','SELECT p.*,c.quantity AS cart_quantity,') + ''' JOIN marketplace.cart_items c ON c.product_id=p.id
        WHERE c.customer_id=%s ORDER BY p.id''' + (' FOR UPDATE OF p,c' if lock else ''), (uid,)).fetchall()


def quantities(conn, uid):
    return {r['product_id']: r['quantity'] for r in conn.execute('SELECT product_id,quantity FROM marketplace.cart_items WHERE customer_id=%s', (uid,)).fetchall()}


def available(row):
    return row['status']=='published' and row['listing_type']=='sale' and row['stock']>0


def check_items(rows, counts):
    if not rows:
        raise HTTPException(409, 'Your cart is empty.')
    for p in rows:
        if not available(p) or p['stock'] < counts[p['id']]:
            raise HTTPException(409, f"{p['name']} is unavailable or has insufficient stock. Update your cart.")


@router.get('/cart')
async def get_cart(request: Request, user=Depends(principal), conn=Depends(connection, scope='function')):
    rows = cart_rows(conn, user['user_id'])
    counts = {p['id']:p['cart_quantity'] for p in rows}
    visible = {str(p['id']):p for p in await serialize(request, [p for p in rows if available(p)])}
    items = []
    for p in rows:
        product = visible.get(str(p['id']), {'id':str(p['id']), 'name':p['name'], 'amount':str(p['price']), 'price':str(p['price']), 'image':'', 'stock':p['stock']})
        # A cart is customer-facing even when its owner also has an admin role.
        product = {k:v for k,v in product.items() if k not in ('seller_email','imageKeys')}
        items.append({'productId':str(p['id']), 'quantity':counts[p['id']], 'stock':p['stock'],
                      'available':available(p) and p['stock']>=counts[p['id']], 'product':product})
    subtotal = sum((p['price']*counts[p['id']] for p in rows), ZERO)
    return {'items':items, 'count':sum(counts.values()), 'subtotal':str(money(subtotal))}


def write_cart(conn, user, product_id, quantity, add=False):
    buyer_lock(conn, user)
    if quantity==0:
        conn.execute('DELETE FROM marketplace.cart_items WHERE customer_id=%s AND product_id=%s', (user['user_id'],product_id))
        return {'ok':True}
    row = conn.execute('SELECT * FROM marketplace.products WHERE id=%s FOR UPDATE', (product_id,)).fetchone()
    if not row or not available(row):
        raise HTTPException(409, 'This product is unavailable.')
    existing = quantities(conn, user['user_id'])
    wanted = quantity + existing.get(product_id,0) if add else quantity
    if wanted>row['stock']:
        raise HTTPException(409, f"{row['name']}: {row['stock']} available for auctions.")
    if wanted>10000:
        raise HTTPException(409, 'You can add up to 10,000 units of a product.')
    if product_id not in existing and len(existing)>=100:
        raise HTTPException(409, 'Your cart can contain up to 100 different products.')
    conn.execute('''INSERT INTO marketplace.cart_items(customer_id,product_id,quantity) VALUES(%s,%s,%s)
       ON CONFLICT(customer_id,product_id) DO UPDATE SET quantity=EXCLUDED.quantity,updated_at=now()''', (user['user_id'],product_id,wanted))
    return {'ok':True, 'quantity':wanted}


@router.post('/cart/items')
def add_cart(values: CartAdd, user=Depends(principal), conn=Depends(connection, scope='function')):
    return write_cart(conn,user,values.product_id,values.quantity,True)


@router.patch('/cart/items/{product_id}')
def set_cart(product_id: UUID, values: CartQuantity, user=Depends(principal), conn=Depends(connection, scope='function')):
    return write_cart(conn,user,product_id,values.quantity)


def delivery_policy(conn):
    # No area policy: use the merchant-entered fees, once per listing.
    # A deliberately disabled admin policy must never fall back to enabled.
    row = conn.execute('SELECT * FROM marketplace.delivery_policy WHERE id=true FOR SHARE').fetchone()
    if row is not None:
        return row
    return {'active': True, 'revision': 'seller-fees-v1', 'charge_basis': 'listing',
            'product_fee_mode': 'add', 'discount_percent': ZERO,
            'discount_min_quantity': 2, 'combine_sellers': False,
            'eligible_categories': [], 'zones': [], 'source': 'seller_fees'}


@router.get('/delivery/areas')
def delivery_areas(user=Depends(principal), conn=Depends(connection, scope='function')):
    row = delivery_policy(conn)
    return {'configured': row['active'], 'source': row.get('source', 'area_rates'),
            'zones': [{'name': z['name'], 'areas': z['areas']} for z in row['zones']] if row['active'] else []}


@router.get('/admin/delivery-policy')
def get_policy(user=Depends(admin), conn=Depends(connection, scope='function')):
    row = conn.execute('SELECT * FROM marketplace.delivery_policy WHERE id=true').fetchone()
    if row:
        return row
    # Legacy seller-fee deployments have no delivery_policy row. Expose the
    # distinct areas already present in orders so admin cards and configuration
    # screens reflect the real delivery areas instead of showing zero.
    areas = [r['area'] for r in conn.execute("""
        SELECT DISTINCT NULLIF(btrim(address->>'area'),'') AS area
        FROM marketplace.orders
        WHERE NULLIF(btrim(address->>'area'),'') IS NOT NULL
        ORDER BY area
    """).fetchall()]
    return {'active': bool(areas), 'revision': 'seller-fees-v1', 'charge_basis': 'listing',
            'product_fee_mode': 'add', 'discount_percent': Decimal('0'),
            'discount_min_quantity': 2, 'combine_sellers': False,
            'eligible_categories': [], 'zones': [
                {'name': area, 'areas': [area], 'fee': '0.00', 'discount_eligible': False}
                for area in areas
            ], 'source': 'seller_fees'}


@router.post('/admin/delivery-policy')
def configure_policy(values: DeliveryPolicy, user=Depends(admin), conn=Depends(connection, scope='function')):
    revision = uuid4()
    conn.execute('''INSERT INTO marketplace.delivery_policy(id,revision,active,charge_basis,product_fee_mode,discount_percent,
      discount_min_quantity,combine_sellers,eligible_categories,zones) VALUES(true,%s,%s,%s,%s,%s,%s,%s,%s,%s)
      ON CONFLICT(id) DO UPDATE SET revision=EXCLUDED.revision,active=EXCLUDED.active,charge_basis=EXCLUDED.charge_basis,
      product_fee_mode=EXCLUDED.product_fee_mode,discount_percent=EXCLUDED.discount_percent,
      discount_min_quantity=EXCLUDED.discount_min_quantity,combine_sellers=EXCLUDED.combine_sellers,
      eligible_categories=EXCLUDED.eligible_categories,zones=EXCLUDED.zones,updated_at=now()''',
      (revision,values.active,values.charge_basis,values.product_fee_mode,values.discount_percent,values.discount_min_quantity,
       values.combine_sellers,Jsonb(values.eligible_categories),Jsonb([z.model_dump(mode='json') for z in values.zones])))
    return {'revision':str(revision)}


def allocate(amount, weights):
    """Exact cents, deterministic largest-remainder allocation among sellers."""
    amount=money(amount)
    total=sum(weights.values(), ZERO)
    if not total:
        return {key:ZERO for key in weights}
    cents=int(amount*100)
    raw={k:Decimal(cents)*v/total for k,v in weights.items()}
    result={k:int(v) for k,v in raw.items()}
    for key in sorted(weights,key=lambda k:(-(raw[k]-result[k]),k))[:cents-sum(result.values())]:
        result[key]+=1
    return {k:money(Decimal(v)/100) for k,v in result.items()}


def calculate(conn, uid, address, lock=False, selection=None, auction=None):
    # SHARE prevents a policy change while an order is being priced/committed.
    policy=delivery_policy(conn)
    if not policy['active']:
        raise HTTPException(503, 'Delivery rates and discount rules are not configured. Order confirmation is unavailable.')
    zone=next((z for z in policy['zones'] if normalized(address.area) in [normalized(a) for a in z['areas']]),None)
    if policy.get('source') == 'seller_fees':
        zone = {'name': 'Seller delivery fees', 'areas': [normalized(address.area)], 'fee': '0.00', 'discount_eligible': False}
    if not zone:
        raise HTTPException(422, 'Delivery is not supported for this area. Choose a configured delivery area.')
    if auction:
        # Auction inventory was reserved at publication, independently of the cart.
        rows=[{**auction['product_snapshot'], 'id':auction['product_id'], 'seller_id':auction['seller_id'],
               'price':auction['winning_amount'], 'delivery_fee':Decimal(auction['product_snapshot']['delivery_fee'])}]
        counts={auction['product_id']:1}
    else:
        rows=cart_rows(conn,uid,lock)
        if selection:
            rows=[p for p in rows if p['id']==selection]
        counts={p['id']:1 if selection else p['cart_quantity'] for p in rows}
        check_items(rows,counts)
    groups={}
    for p in rows:
        group=groups.setdefault(p['seller_id'], {'seller_id':p['seller_id'],'seller_name':p['seller_name'],'items':[], 'subtotal':ZERO, 'delivery_fee':ZERO, 'delivery_discount':ZERO})
        line=money(p['price']*counts[p['id']])
        group['subtotal']+=line
        group['items'].append({'product_id':str(p['id']), 'quantity':counts[p['id']], 'unit_price':str(p['price']), 'subtotal':str(line),
            'product':{'name':p['name'],'description':p['description'],'category':p['category'],'condition':p['condition'],
                       'location':p['location'],'image_keys':p['images'],'listing_type':p['listing_type']}})
    base=money(zone['fee'])
    for group in groups.values():
        n=len(group['items']) if policy['charge_basis']=='listing' else 1
        group['delivery_fee']=base*n if policy['charge_basis']!='order' else ZERO
    if policy['charge_basis']=='order':
        allocated=allocate(base,{key:g['subtotal'] for key,g in groups.items()})
        for key,group in groups.items():
            group['delivery_fee']=allocated[key]
    # Allocate each seller's base charge to its listings before adding any
    # listing-specific fees; discounts never include ineligible listing fees.
    line_fees={}
    for key,group in groups.items():
        weights={item['product_id']:Decimal(1) for item in group['items']}
        line_fees.update(allocate(group['delivery_fee'],weights))
    if policy['product_fee_mode']=='add':
        for p in rows:
            fee=money(p['delivery_fee']*counts[p['id']])
            groups[p['seller_id']]['delivery_fee']+=fee
            line_fees[str(p['id'])]+=fee
    eligible=[p for p in rows if zone['discount_eligible'] and (not policy['eligible_categories'] or p['category'] in policy['eligible_categories'])]
    eligible_counts={key:sum(counts[p['id']] for p in eligible if p['seller_id']==key) for key in groups}
    combined=sum(eligible_counts.values())
    for key,group in groups.items():
        eligible_count=eligible_counts[key]
        if eligible_count and (combined if policy['combine_sellers'] else eligible_count)>=policy['discount_min_quantity']:
            # Only the delivery share belonging to eligible listings is discounted.
            share=sum((line_fees[str(p['id'])] for p in eligible if p['seller_id']==key),ZERO)
            group['delivery_discount']=money(share*policy['discount_percent']/100)
        group['commission']=money(group['subtotal']*Decimal('.05'))
        group['seller_earnings']=group['subtotal']-group['commission']
    subtotal=sum((g['subtotal'] for g in groups.values()),ZERO)
    fee=sum((g['delivery_fee'] for g in groups.values()),ZERO)
    discount=sum((g['delivery_discount'] for g in groups.values()),ZERO)
    if subtotal+fee>Decimal('999999999999999999.99'):
        raise HTTPException(422,'The order exceeds the supported amount limit. Split the cart into smaller orders.')
    result={'item_count':sum(counts.values()),'selection':str(selection) if selection else None,'address':address.model_dump(), 'subtotal':str(money(subtotal)), 'delivery_fee':str(money(fee)),
        'delivery_discount':str(money(discount)), 'total':str(money(subtotal+fee-discount)),
        'groups':[{k:str(v) if isinstance(v,Decimal) else v for k,v in g.items()} for key,g in sorted(groups.items())],
        'delivery_rule':{'revision':str(policy['revision']), 'zone':zone, 'charge_basis':policy['charge_basis'],
            'product_fee_mode':policy['product_fee_mode'],'discount_percent':str(policy['discount_percent']),
            'discount_min_quantity':policy['discount_min_quantity'],'combine_sellers':policy['combine_sellers'],
            'eligible_categories':policy['eligible_categories'],'commission_percent':'5.00'}}
    fingerprint=hashlib.sha256(json.dumps(result,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    return result,fingerprint


def customer_breakdown(snapshot):
    return {**{k:snapshot[k] for k in ('address','subtotal','delivery_fee','delivery_discount','total','item_count')},
        'sellers':[{k:g[k] for k in ('seller_id','seller_name','subtotal','delivery_fee','delivery_discount')} for g in snapshot['groups']]}


@router.post('/delivery/quote')
def quote(address: QuoteInput, user=Depends(principal), conn=Depends(connection, scope='function')):
    buyer_lock(conn,user)
    snapshot,fingerprint=calculate(conn,user['user_id'],Address(**address.model_dump(exclude={'product_id'})),selection=address.product_id)
    quote_id=uuid4()
    conn.execute('INSERT INTO marketplace.delivery_quotes(id,customer_id,fingerprint,snapshot) VALUES(%s,%s,%s,%s)',
                 (quote_id,user['user_id'],fingerprint,Jsonb(snapshot)))
    return {'quote_id':str(quote_id),'expires_in_seconds':600,**customer_breakdown(snapshot)}


def order_view(conn, order, role, seller_id=None):
    groups=conn.execute('SELECT * FROM marketplace.order_sellers WHERE order_id=%s'+(' AND seller_id=%s' if seller_id else '')+' ORDER BY seller_id',
                        (order['id'],seller_id) if seller_id else (order['id'],)).fetchall()
    if seller_id and not groups:
        raise HTTPException(404,'Order not found.')
    result={k:order[k] for k in ('id','status','payment_status','address','created_at','cancelled_at')}
    result['paid_at']=order.get('paid_at')
    result['payment_details']=order.get('payment_details') or {}
    if role!='seller' and result['payment_details'].get('mode')=='monime':
        result['charge_total']=result['payment_details']['total']
    if role!='seller':
        result.update({k:str(order[k]) for k in ('subtotal','delivery_fee','delivery_discount','total')})
    if role=='admin':
        result['customer_id']=order['customer_id']
        result['delivery_rule']=order['delivery_rule']
    if role!='seller':
        active=sum((g['subtotal']+g['delivery_fee']-g['delivery_discount'] for g in groups if g['status']!='cancelled'),ZERO)
        result['active_total']=str(money(active))
        result['cancelled_total']=str(money(order['total']-active))
    result['sellers']=[]
    for group in groups:
        visible={k:group[k] for k in ('seller_id','seller_name','status','cancelled_at')}
        visible.update({k:str(group[k]) for k in ('subtotal','delivery_fee','delivery_discount')})
        if role in ('seller','admin'):
            visible.update({k:str(group[k]) for k in ('commission','seller_earnings')})
            payout=conn.execute('SELECT status,amount,failure_code FROM marketplace.monime_payouts WHERE order_id=%s AND seller_id=%s ORDER BY created_at DESC LIMIT 1',(order['id'],group['seller_id'])).fetchone()
            visible['payout']=dict(payout) if payout else None
            visible['buyer_funded_fees']=group.get('buyer_funded_fees',False)
            visible['commission_percent']=order.get('payment_details',{}).get('platform_fee_percent','5.00')
            visible['pending_commission']=str(group['commission'] if group['status']!='cancelled' else ZERO)
            visible['pending_earnings']=str(group['seller_earnings'] if group['status']!='cancelled' else ZERO)
        items=conn.execute('SELECT * FROM marketplace.order_items WHERE order_id=%s AND seller_id=%s ORDER BY product_id',(order['id'],group['seller_id'])).fetchall()
        visible['items']=[{'product_id':p['product_id'],'product':{k:v for k,v in p['product_snapshot'].items() if k!='image_keys'},
            'quantity':p['quantity'],'unit_price':str(p['unit_price']),'subtotal':str(p['subtotal'])} for p in items]
        result['sellers'].append(visible)
    return result


@router.post('/orders', status_code=201)
def place(values: PlaceOrder, user=Depends(principal), conn=Depends(connection, scope='function')):
    buyer_lock(conn,user)
    request_hash=hashlib.sha256(str(values.quote_id).encode()).hexdigest()
    existing=conn.execute('SELECT * FROM marketplace.orders WHERE customer_id=%s AND idempotency_key=%s',(user['user_id'],values.idempotency_key)).fetchone()
    if existing:
        if existing['request_hash']!=request_hash:
            raise HTTPException(409,'This submission key was already used for another order.')
        return order_view(conn,existing,'customer')
    quoted=conn.execute('SELECT *,expires_at>now() AS valid FROM marketplace.delivery_quotes WHERE id=%s AND customer_id=%s FOR UPDATE',(values.quote_id,user['user_id'])).fetchone()
    if not quoted:
        raise HTTPException(404,'Delivery quote not found.')
    if not quoted['valid']:
        raise HTTPException(409,'Delivery quote expired. Request a fresh quote before confirming.')
    if quoted.get('auction_id'):
        raise HTTPException(409,'Use the winner-order endpoint for this quote.')
    if conn.execute('SELECT 1 FROM marketplace.orders WHERE quote_id=%s',(values.quote_id,)).fetchone():
        raise HTTPException(409,'This quote has already been used. Refresh your orders.')
    snapshot,fingerprint=calculate(conn,user['user_id'],Address(**quoted['snapshot']['address']),True,UUID(quoted['snapshot']['selection']) if quoted['snapshot'].get('selection') else None)
    if fingerprint!=quoted['fingerprint']:
        raise HTTPException(409,'Cart, prices or delivery rules changed. Review a new delivery quote.')
    order_id=uuid4()
    order=conn.execute('''INSERT INTO marketplace.orders(id,customer_id,idempotency_key,quote_id,request_hash,address,subtotal,delivery_fee,delivery_discount,total,delivery_rule)
      VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
      (order_id,user['user_id'],values.idempotency_key,values.quote_id,request_hash,Jsonb(snapshot['address']),snapshot['subtotal'],snapshot['delivery_fee'],
       snapshot['delivery_discount'],snapshot['total'],Jsonb(snapshot['delivery_rule']))).fetchone()
    for group in snapshot['groups']:
        conn.execute('''INSERT INTO marketplace.order_sellers(order_id,seller_id,seller_name,subtotal,delivery_fee,delivery_discount,commission,seller_earnings)
          VALUES(%s,%s,%s,%s,%s,%s,%s,%s)''',(order_id,group['seller_id'],group['seller_name'],group['subtotal'],group['delivery_fee'],group['delivery_discount'],group['commission'],group['seller_earnings']))
        for item in group['items']:
            changed=conn.execute('''UPDATE marketplace.products SET stock=stock-%s,updated_at=now()
               WHERE id=%s AND stock>=%s AND status='published' AND listing_type='sale' RETURNING id''', (item['quantity'],item['product_id'],item['quantity'])).fetchone()
            if not changed:
                raise HTTPException(409,'Stock changed. Update your cart and quote.')
            conn.execute('''INSERT INTO marketplace.order_items(id,order_id,seller_id,product_id,product_snapshot,quantity,unit_price,subtotal)
               VALUES(%s,%s,%s,%s,%s,%s,%s,%s)''',(uuid4(),order_id,group['seller_id'],item['product_id'],Jsonb(item['product']),item['quantity'],item['unit_price'],item['subtotal']))
    for group in snapshot['groups']:
        for item in group['items']:
            conn.execute('DELETE FROM marketplace.cart_items WHERE customer_id=%s AND product_id=%s AND quantity=%s',(user['user_id'],item['product_id'],item['quantity']))
            conn.execute('UPDATE marketplace.cart_items SET quantity=quantity-%s,updated_at=now() WHERE customer_id=%s AND product_id=%s AND quantity>%s',(item['quantity'],user['user_id'],item['product_id'],item['quantity']))
        event(conn,user['user_id'],'new_unpaid_order',order_id,group['seller_id'],{'order_id':str(order_id)})
    event(conn,user['user_id'],'unpaid_order_created',order_id,user['user_id'],{'order_id':str(order_id)})
    return order_view(conn,order,'customer')


class SimulationPayment(Input):
    provider: Literal['orange', 'afri'] | None = None
    phone: str | None = Field(default=None, pattern=r'^(?:\+?232|0)?[0-9]{8}$')


@router.post('/orders/{order_id}/simulate-payment')
def simulate_payment(order_id:UUID,values:SimulationPayment,user=Depends(principal),conn=Depends(connection,scope='function')):
    raise HTTPException(410, 'Demo payments have been removed. Use Monime checkout.')


def order_list(conn, user, role, limit, offset):
    where='TRUE' if role=='admin' else 'o.customer_id=%s' if role=='customer' else 'EXISTS(SELECT 1 FROM marketplace.order_sellers s WHERE s.order_id=o.id AND s.seller_id=%s)'
    params=[] if role=='admin' else [user['user_id']]
    total=conn.execute('SELECT count(*) AS n FROM marketplace.orders o WHERE '+where,params).fetchone()['n']
    orders=conn.execute('SELECT o.* FROM marketplace.orders o WHERE '+where+' ORDER BY o.created_at DESC,o.id DESC LIMIT %s OFFSET %s',[*params,limit,offset]).fetchall()
    return {'items':[order_view(conn,o,role,user['user_id'] if role=='seller' else None) for o in orders],'total':total,'limit':limit,'offset':offset}


@router.get('/orders')
def my_orders(limit:int=Query(24,ge=1,le=100),offset:int=Query(0,ge=0),user=Depends(principal),conn=Depends(connection,scope='function')):
    return order_list(conn,user,'customer',limit,offset)


@router.get('/seller/orders')
def sold_orders(limit:int=Query(24,ge=1,le=100),offset:int=Query(0,ge=0),user=Depends(seller),conn=Depends(connection,scope='function')):
    return order_list(conn,user,'seller',limit,offset)


@router.get('/seller/commissions')
def seller_commissions(user=Depends(seller),conn=Depends(connection,scope='function')):
    row=conn.execute("""SELECT COALESCE(sum(os.commission),0) AS commission,COALESCE(sum(os.seller_earnings),0) AS earnings
        FROM marketplace.order_sellers os JOIN marketplace.orders o ON o.id=os.order_id
        WHERE os.seller_id=%s AND os.status!='cancelled' AND o.payment_status='paid'""",(user['user_id'],)).fetchone()
    return {'commission_percent':'5.00','commission_earned':str(money(row['commission'])),
            'seller_earnings':str(money(row['earnings'])),'payment_mode':'monime'}


@router.get('/admin/orders')
def all_orders(limit:int=Query(24,ge=1,le=100),offset:int=Query(0,ge=0),user=Depends(admin),conn=Depends(connection,scope='function')):
    return order_list(conn,user,'admin',limit,offset)


def find_order(conn, order_id, user, role, lock=False):
    row=conn.execute('SELECT * FROM marketplace.orders WHERE id=%s'+(' FOR UPDATE' if lock else ''),(order_id,)).fetchone()
    if not row or (role=='customer' and row['customer_id']!=user['user_id']):
        raise HTTPException(404,'Order not found.')
    if role=='seller' and not conn.execute('SELECT 1 FROM marketplace.order_sellers WHERE order_id=%s AND seller_id=%s',(order_id,user['user_id'])).fetchone():
        raise HTTPException(404,'Order not found.')
    return row


@router.get('/orders/{order_id}')
def my_order(order_id:UUID,user=Depends(principal),conn=Depends(connection,scope='function')):
    return order_view(conn,find_order(conn,order_id,user,'customer'),'customer')


@router.get('/seller/orders/{order_id}')
def sold_order(order_id:UUID,user=Depends(seller),conn=Depends(connection,scope='function')):
    return order_view(conn,find_order(conn,order_id,user,'seller'),'seller',user['user_id'])


@router.get('/admin/orders/{order_id}')
def full_order(order_id:UUID,user=Depends(admin),conn=Depends(connection,scope='function')):
    return order_view(conn,find_order(conn,order_id,user,'admin'),'admin')


@router.delete('/admin/orders/{order_id}')
def delete_admin_order(order_id:UUID,user=Depends(admin),conn=Depends(connection,scope='function')):
    order=find_order(conn,order_id,user,'admin',True)
    if order['payment_status']!='unpaid':
        raise HTTPException(409,'Only unpaid orders can be deleted.')
    if conn.execute('SELECT 1 FROM marketplace.monime_checkouts WHERE order_id=%s',(order_id,)).fetchone():
        raise HTTPException(409,'Payment records must be retained for reconciliation.')
    # Preserve financial, dispute, auction and customer support history.
    linked=conn.execute('''SELECT
        EXISTS(SELECT 1 FROM marketplace.disputes WHERE order_id=%s) AS dispute,
        EXISTS(SELECT 1 FROM marketplace.conversations WHERE order_id=%s) AS conversation,
        EXISTS(SELECT 1 FROM marketplace.auctions WHERE winner_order_id=%s) AS auction''',
        (order_id,order_id,order_id)).fetchone()
    if any(linked.values()):
        raise HTTPException(409,'This order has linked payment, dispute, auction or support records and cannot be deleted.')
    # Cancellation restores any reserved stock once. It runs in the same
    # transaction as deletion, so a failure rolls both operations back.
    if order['status']!='cancelled':
        cancel(conn,order_id,user,'admin')
    conn.execute('DELETE FROM marketplace.order_items WHERE order_id=%s',(order_id,))
    conn.execute('DELETE FROM marketplace.order_sellers WHERE order_id=%s',(order_id,))
    conn.execute('DELETE FROM marketplace.orders WHERE id=%s',(order_id,))
    event(conn,user['user_id'],'order_deleted',order_id,order['customer_id'],{'order_id':str(order_id)})
    return {'deleted':True,'order_id':str(order_id)}


def cancel(conn,order_id,user,role):
    order=find_order(conn,order_id,user,role,True)
    if order['payment_status']!='unpaid':
        raise HTTPException(409,'Paid order cancellation requires payment/refund verification.')
    if conn.execute("SELECT 1 FROM marketplace.monime_checkouts WHERE order_id=%s AND status NOT IN ('expired','cancelled')",(order_id,)).fetchone():
        raise HTTPException(409,'A payment is open or awaiting verification. Close the Monime checkout and refresh payment status before cancelling.')
    seller_id=user['user_id'] if role=='seller' else None
    params=(order_id,seller_id) if seller_id else (order_id,)
    suffix=' AND seller_id=%s' if seller_id else ''
    # Lock products in the same global order as placement, even across sellers.
    conn.execute('''SELECT p.id FROM marketplace.products p JOIN marketplace.order_items i ON i.product_id=p.id
       WHERE i.order_id=%s'''+(' AND i.seller_id=%s' if seller_id else '')+' ORDER BY p.id FOR UPDATE OF p',params).fetchall()
    restored=conn.execute('UPDATE marketplace.order_items SET stock_restored=true WHERE order_id=%s AND stock_restored=false'+suffix+' RETURNING product_id,quantity',params).fetchall()
    if restored:
        event(conn,user['user_id'],'order_cancelled',order_id,order['customer_id'],{'order_id':str(order_id)})
        for group in conn.execute('SELECT seller_id FROM marketplace.order_sellers WHERE order_id=%s'+suffix,params).fetchall():
            event(conn,user['user_id'],'order_items_cancelled',order_id,group['seller_id'],{'order_id':str(order_id)})
    for item in restored:
        conn.execute('UPDATE marketplace.products SET stock=stock+%s,updated_at=now() WHERE id=%s',(item['quantity'],item['product_id']))
    conn.execute("UPDATE marketplace.order_sellers SET status='cancelled',cancelled_at=COALESCE(cancelled_at,now()) WHERE order_id=%s"+suffix,params)
    if not conn.execute("SELECT 1 FROM marketplace.order_sellers WHERE order_id=%s AND status!='cancelled'",(order_id,)).fetchone():
        order=conn.execute("UPDATE marketplace.orders SET status='cancelled',cancelled_at=COALESCE(cancelled_at,now()) WHERE id=%s RETURNING *",(order_id,)).fetchone()
    return order_view(conn,order,role,seller_id)


@router.post('/orders/{order_id}/cancel')
def cancel_mine(order_id:UUID,user=Depends(principal),conn=Depends(connection,scope='function')):
    return cancel(conn,order_id,user,'customer')


@router.patch('/seller/orders/{order_id}/status')
def seller_status(order_id:UUID,values:Transition,user=Depends(seller),conn=Depends(connection,scope='function')):
    order=find_order(conn,order_id,user,'seller',True)
    if values.status=='cancelled':
        return cancel(conn,order_id,user,'seller')
    if order['payment_status']!='paid':
        raise HTTPException(409,'Order status can change only after payment is confirmed.')
    if order['status']=='pending_confirmation':
        raise HTTPException(409,'An administrator must confirm this order before fulfilment.')
    current=conn.execute('SELECT status FROM marketplace.order_sellers WHERE order_id=%s AND seller_id=%s',(order_id,user['user_id'])).fetchone()['status']
    allowed={'confirmed':('shipped',),'processing':('shipped',),'shipped':('delivered',),'delivered':()}
    if values.status not in allowed.get(current,()):
        raise HTTPException(409,'Seller order status must progress from processing to shipped to delivered.')
    conn.execute('UPDATE marketplace.order_sellers SET status=%s WHERE order_id=%s AND seller_id=%s',(values.status,order_id,user['user_id']))
    statuses=conn.execute('SELECT status FROM marketplace.order_sellers WHERE order_id=%s AND status!=\'cancelled\'',(order_id,)).fetchall()
    overall='delivered' if statuses and all(x['status']=='delivered' for x in statuses) else 'shipped' if any(x['status'] in ('shipped','delivered') for x in statuses) else 'processing'
    conn.execute('UPDATE marketplace.orders SET status=%s,updated_at=now() WHERE id=%s',(overall,order_id))
    return order_view(conn,find_order(conn,order_id,user,'seller'), 'seller',user['user_id'])


@router.post('/admin/orders/{order_id}/confirm')
def confirm_order(order_id:UUID,user=Depends(admin),conn=Depends(connection,scope='function')):
    # The order row lock serializes payment, confirmation and fulfilment changes.
    order=find_order(conn,order_id,user,'admin',True)
    if order['payment_status']!='paid':
        raise HTTPException(409,'Record payment before confirming this order.')
    if order['status'] in ('confirmed','processing','shipped','delivered'):
        return order_view(conn,order,'admin')
    if order['status']!='pending_confirmation':
        raise HTTPException(409,'Only paid orders awaiting confirmation can be confirmed.')
    conn.execute("UPDATE marketplace.order_sellers SET status='confirmed' WHERE order_id=%s AND status='pending_confirmation'",(order_id,))
    order=conn.execute("""UPDATE marketplace.orders SET status='confirmed',confirmed_at=now(),confirmed_by=%s,updated_at=now()
        WHERE id=%s RETURNING *""",(user['user_id'],order_id)).fetchone()
    target={'order_id':str(order_id)}
    event(conn,user['user_id'],'order_confirmed',order_id,order['customer_id'],target)
    for group in conn.execute("SELECT seller_id FROM marketplace.order_sellers WHERE order_id=%s AND status!='cancelled'",(order_id,)).fetchall():
        event(conn,user['user_id'],'order_confirmed',order_id,group['seller_id'],target)
    return order_view(conn,order,'admin')


@router.patch('/admin/orders/{order_id}/status')
def admin_status(order_id:UUID,values:Transition,user=Depends(admin),conn=Depends(connection,scope='function')):
    order=find_order(conn,order_id,user,'admin',True)
    if values.status=='cancelled':
        return cancel(conn,order_id,user,'admin')
    if order['payment_status']!='paid':
        raise HTTPException(409,'Order status can change only after payment is confirmed.')
    allowed={'confirmed':('processing','shipped'),'processing':('shipped',),'shipped':('delivered',),'delivered':()}
    if values.status not in allowed.get(order['status'],()):
        raise HTTPException(409,'Confirm the paid order first, then progress fulfilment without moving backwards.')
    conn.execute("UPDATE marketplace.order_sellers SET status=%s WHERE order_id=%s AND status!='cancelled'",(values.status,order_id))
    conn.execute('UPDATE marketplace.orders SET status=%s,updated_at=now() WHERE id=%s',(values.status,order_id))
    return order_view(conn,find_order(conn,order_id,user,'admin'),'admin')


def payment_receipt(conn, order_id, user, role):
    order = find_order(conn, order_id, user, role)
    if order['payment_status'] != 'paid':
        raise HTTPException(409, 'A receipt is available after payment is confirmed.')
    view = order_view(conn, order, role, user['user_id'] if role == 'seller' else None)
    return receipt_document(view, role)


@router.get('/orders/{order_id}/receipt')
def customer_receipt(order_id: UUID, user=Depends(principal), conn=Depends(connection, scope='function')):
    return payment_receipt(conn, order_id, user, 'customer')


@router.get('/seller/orders/{order_id}/receipt')
def seller_receipt(order_id: UUID, user=Depends(seller), conn=Depends(connection, scope='function')):
    return payment_receipt(conn, order_id, user, 'seller')


@router.get('/admin/orders/{order_id}/receipt')
def administrator_receipt(order_id: UUID, user=Depends(admin), conn=Depends(connection, scope='function')):
    return payment_receipt(conn, order_id, user, 'admin')
