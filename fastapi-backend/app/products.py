"""Stored listings. Archiving never deletes a product or changes its identity."""
import json
from decimal import Decimal, ROUND_HALF_UP
from datetime import datetime
from typing import Literal
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import Field, StrictInt, field_validator

from .auth import admin, principal, seller
from .db import connection
from .models import Input


class ProductInput(Input):
    name: str = Field(min_length=1, max_length=200)
    category: str = Field(min_length=1, max_length=100)
    description: str = Field(min_length=1, max_length=10000)
    price: Decimal = Field(gt=0, max_digits=16, decimal_places=2)
    stock: StrictInt = Field(ge=1, le=2147483647)
    deliveryFee: Decimal = Field(default=Decimal('0'), ge=0, max_digits=16, decimal_places=2)
    condition: Literal['New', 'Used', 'Refurbished']
    images: list[str] = Field(min_length=1, max_length=5)
    location: str = Field(min_length=1, max_length=300)
    listing_type: Literal['sale'] = 'sale'  # Auctions reserve units through /seller/auctions.
    expected_updated_at: datetime | None = None

    @field_validator('price', 'deliveryFee', mode='before')
    @classmethod
    def money(cls, value):
        if isinstance(value, bool):
            raise ValueError('Enter a decimal amount')
        return value

    @field_validator('name', 'category', 'description', 'location')
    @classmethod
    def text(cls, value):
        if '\x00' in value:
            raise ValueError('Invalid text')
        return value


class ProductStatus(Input):
    status: Literal['published', 'hidden', 'archived']


PRODUCT_DISCOUNT_PERCENT = Decimal('10')


def discounted_product_price(original_price: Decimal):
    discount_percent = PRODUCT_DISCOUNT_PERCENT
    price = (original_price * (Decimal('100') - discount_percent) / Decimal('100')).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    return price, discount_percent


async def media(request, path, keys):
    try:
        result = await request.app.state.upstream.post(path, json={'keys': keys},
            headers={'Authorization': request.headers.get('authorization', '')})
        data = result.json()
    except (httpx.HTTPError, ValueError):
        raise HTTPException(503, 'Image storage temporarily unavailable.') from None
    # Catalog visibility must not depend on optional image signing. If the
    # media service rejects/temporarily fails, keep products in the response
    # and let the client render its image placeholder.
    if result.is_error:
        return {}
    return data


async def serialize(request, rows, primary_only=False):
    # Some older stored listings have no image array. Keep them visible rather
    # than failing the entire customer catalog while resolving media.
    keys = list(dict.fromkeys(key for row in rows for key in ((row.get('images') or [])[:1] if primary_only else (row.get('images') or []))))
    urls = await media(request, '/media/resolve', keys) if keys else {}
    return [{**row, 'price': str(row['price']), 'amount': str(row['price']),
             'originalPrice': str(row.get('original_price', row['price'])), 'discountPercent': str(row.get('discount_percent', 0)),
             'deliveryFee': str(row['delivery_fee']), 'imageKeys': row['images'],
             'images': [urls.get(k, '') for k in (row.get('images') or [])],
             'image': urls.get((row.get('images') or [''])[0], '') if row.get('images') else '',
             'sellerName': row['seller_name'], 'archived': row['status'] == 'archived', 'brand': ''}
            for row in rows]


router = APIRouter()
SELECT = '''SELECT p.*,u.name AS seller_name,u.email AS seller_email,u.business_name AS seller_business
 FROM marketplace.products p JOIN marketplace.profiles u ON u.user_id=p.seller_id'''


async def listing(request, conn, where, params, limit, offset, q, category, primary_only=False):
    if q:
        where += " AND (strpos(lower(p.name),lower(%s))>0 OR strpos(lower(p.description),lower(%s))>0)"
        params += [q, q]
    if category:
        where += ' AND p.category=%s'
        params += [category]
    total = conn.execute('SELECT count(*) AS total FROM marketplace.products p WHERE ' + where, params).fetchone()['total']
    rows = conn.execute(SELECT + ' WHERE ' + where + ' ORDER BY p.created_at DESC,p.id DESC LIMIT %s OFFSET %s', [*params, limit, offset]).fetchall()
    return {'items': await serialize(request, rows, primary_only), 'total': total, 'limit': limit, 'offset': offset}


@router.get('/products')
async def catalog(request: Request, limit: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0),
                  q: str = Query('', max_length=200), category: str = Query('', max_length=100),
                  conn=Depends(connection, scope='function')):
    # Customer catalog matches the admin's Active Products metric exactly:
    # published, in-stock sale listings only.
    result = await listing(request, conn, "p.status='published' AND p.stock>0 AND p.listing_type='sale'", [], limit, offset, q, category, primary_only=True)
    # Customer responses never expose seller account emails or raw storage keys.
    for row in result['items']:
        for key in ('seller_email', 'imageKeys'):
            row.pop(key, None)
    return result


@router.get('/products/{product_id}')
async def detail(product_id: UUID, request: Request, conn=Depends(connection, scope='function')):
    rows = conn.execute(SELECT + " WHERE p.id=%s AND p.status='published' AND p.stock>0 AND p.listing_type='sale'", (product_id,)).fetchall()
    if not rows:
        raise HTTPException(404, 'Product unavailable.')
    row = (await serialize(request, rows))[0]
    row.pop('seller_email', None)
    row.pop('imageKeys', None)
    return row


@router.get('/seller/products')
async def mine(request: Request, limit: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0),
               user=Depends(seller), conn=Depends(connection, scope='function')):
    return await listing(request, conn, "p.seller_id=%s AND p.status!='archived'", [user['user_id']], limit, offset, '', '')


@router.post('/products', status_code=201)
@router.post('/seller/products', status_code=201)
async def create(values: ProductInput, request: Request, user=Depends(seller), conn=Depends(connection, scope='function')):
    await media(request, '/media/verify', values.images)
    product_id = uuid4()
    price, discount_percent = discounted_product_price(values.price)
    # Set the catalog visibility fields explicitly. This prevents older database
    # defaults/triggers from leaving a newly published seller listing invisible
    # to the customer catalog.
    conn.execute('''INSERT INTO marketplace.products(id,seller_id,name,category,description,price,original_price,discount_percent,stock,delivery_fee,condition,images,location,status,listing_type)
     VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb,%s,'published','sale')''',
     (product_id,user['user_id'],values.name,values.category,values.description,price,values.price,discount_percent,values.stock,
      values.deliveryFee,values.condition,json.dumps(values.images),values.location))
    return {'id': str(product_id), 'status': 'published'}


@router.patch('/seller/products/{product_id}')
async def edit(product_id: UUID, values: ProductInput, request: Request, user=Depends(seller), conn=Depends(connection, scope='function')):
    row = conn.execute('SELECT * FROM marketplace.products WHERE id=%s AND seller_id=%s FOR UPDATE', (product_id,user['user_id'])).fetchone()
    if not row:
        raise HTTPException(404, 'Product not found.')
    if values.expected_updated_at is not None and row['updated_at'] != values.expected_updated_at:
        raise HTTPException(409, 'Stock or listing details changed. Refresh this product before editing.')
    if row['listing_type'] != 'sale':
        raise HTTPException(409, 'Auction management is not available yet.')
    if row['status'] == 'archived':
        raise HTTPException(409, 'Archived products cannot be edited.')
    await media(request, '/media/verify', values.images)
    price, discount_percent = discounted_product_price(values.price)
    conn.execute('''UPDATE marketplace.products SET name=%s,category=%s,description=%s,price=%s,original_price=%s,discount_percent=%s,stock=%s,
      delivery_fee=%s,condition=%s,images=%s::jsonb,location=%s,updated_at=now() WHERE id=%s AND seller_id=%s''',
      (values.name,values.category,values.description,price,values.price,discount_percent,values.stock,values.deliveryFee,
       values.condition,json.dumps(values.images),values.location,product_id,user['user_id']))
    return {'id': str(product_id), 'status': row['status']}


@router.post('/seller/products/{product_id}/archive')
def archive(product_id: UUID, user=Depends(seller), conn=Depends(connection, scope='function')):
    row = conn.execute("UPDATE marketplace.products SET status='archived',updated_at=now() WHERE id=%s AND seller_id=%s RETURNING id", (product_id,user['user_id'])).fetchone()
    if not row:
        raise HTTPException(404, 'Product not found.')
    return {'id': str(product_id), 'status': 'archived'}


@router.get('/admin/products')
async def all_products(request: Request, limit: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0),
                       q: str = Query('', max_length=200), status: Literal['published','hidden','archived'] | None = None,
                       user=Depends(admin), conn=Depends(connection, scope='function')):
    return await listing(request, conn, 'p.status=%s' if status else "p.status!='archived'", [status] if status else [], limit, offset, q, '')


@router.patch('/admin/products/{product_id}')
def moderate(product_id: UUID, values: ProductStatus, user=Depends(admin), conn=Depends(connection, scope='function')):
    row = conn.execute('UPDATE marketplace.products SET status=%s,updated_at=now() WHERE id=%s RETURNING id', (values.status,product_id)).fetchone()
    if not row:
        raise HTTPException(404, 'Product not found.')
    return {'id': str(product_id), 'status': values.status}
