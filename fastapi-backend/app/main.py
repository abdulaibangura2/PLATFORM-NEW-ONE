import asyncio
import json
import logging
import time
from contextlib import asynccontextmanager
from uuid import UUID, uuid4

import httpx
import psycopg
from fastapi import Depends, FastAPI, HTTPException, Request, Query
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from psycopg_pool import PoolTimeout

from .auth import admin, principal, profile, seller
from .config import Settings
from .db import build_pool, connection
from .models import ApplicationInput, OtpRequestInput, LoginInput, PasswordSetupInput, ProfileInput, RegistrationInput, ResendInput, ReviewInput, VerifyInput


def record_event(conn, actor, kind, record_id, details, audience, recipient=None):
    event_id = uuid4()
    conn.execute('INSERT INTO marketplace.activity_events(id,actor_id,kind,record_id,details) VALUES(%s,%s,%s,%s,%s::jsonb)',
                 (event_id, actor, kind, str(record_id), json.dumps(details)))
    title = kind.replace('_', ' ').capitalize()
    if audience == 'admin':
        conn.execute('INSERT INTO marketplace.notifications(id,recipient_id,audience,event_id,title) VALUES(%s,%s,%s,%s,%s)',
                     (uuid4(), None, 'admin', event_id, title))
    else:
        actor_role = conn.execute('SELECT role FROM marketplace.profiles WHERE user_id=%s', (actor,)).fetchone()
        if actor_role and actor_role['role'] in ('customer', 'seller'):
            conn.execute('INSERT INTO marketplace.notifications(id,recipient_id,audience,event_id,title) VALUES(%s,%s,%s,%s,%s)',
                         (uuid4(), None, 'admin', event_id, title))
    if audience != 'admin' and recipient:
        conn.execute('INSERT INTO marketplace.notifications(id,recipient_id,audience,event_id,title) VALUES(%s,%s,%s,%s,%s)',
                     (uuid4(), recipient, audience, event_id, title))


def create_app(settings=None, pool=None, transport=None):
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app):
        try:
            app.state.pool = pool or build_pool(settings)
            if pool is None:
                app.state.pool.open(wait=True)
        except Exception:
            raise RuntimeError('Database startup failed. Check server configuration and TLS connectivity.') from None
        app.state.upstream = httpx.AsyncClient(base_url=settings.legacy_api_url, timeout=40, transport=transport,
                                               trust_env=False, follow_redirects=False)
        app.state.settings = settings
        async def auction_worker():
            from .auctions import close_due
            while True:
                try:
                    await asyncio.to_thread(close_due, app.state.pool)
                except asyncio.CancelledError:
                    raise
                except Exception:
                    logging.getLogger('uvicorn.error').error('Auction closing iteration failed; retrying. Check migrations and database connectivity.')
                await asyncio.sleep(5)
        worker = asyncio.create_task(auction_worker()) if pool is None else None
        async def payment_worker():
            from .payments import reconcile
            retry_delay = 10
            while True:
                try:
                    await asyncio.to_thread(reconcile, app.state.pool, settings)
                    retry_delay = 10
                except asyncio.CancelledError:
                    raise
                except (psycopg.Error, PoolTimeout, OSError) as exc:
                    # Neon can briefly lose DNS or TCP reachability. Keep the
                    # payment record pending and retry; never mark it paid or
                    # create another payout because the database is offline.
                    retry_delay = min(retry_delay * 2, 60)
                    logging.getLogger('uvicorn.error').warning(
                        'Payment reconciliation deferred: database temporarily unavailable; retrying in %ss.',
                        retry_delay)
                except Exception:
                    retry_delay = min(retry_delay * 2, 60)
                    logging.getLogger('uvicorn.error').exception(
                        'Payment reconciliation deferred after an unexpected error; retrying in %ss.', retry_delay)
                await asyncio.sleep(retry_delay)
        payments_worker = asyncio.create_task(payment_worker()) if pool is None else None
        yield
        if payments_worker:
            payments_worker.cancel()
            try:
                await payments_worker
            except asyncio.CancelledError:
                pass
        if worker:
            worker.cancel()
            try:
                await worker
            except asyncio.CancelledError:
                pass
        await app.state.upstream.aclose()
        if pool is None:
            app.state.pool.close()

    app = FastAPI(title='Auction Platform Shared API', version='1.0.0', lifespan=lifespan,
                  description='Marketplace orders use verified Monime checkout and seller payouts. Seller approval and administrator permissions are verified server-side.')
    app.add_middleware(CORSMiddleware, allow_origins=settings.origins(), allow_credentials=False,
                       allow_methods=['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allow_headers=['Authorization', 'Content-Type'])

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request, exc):
        return JSONResponse(status_code=exc.status_code, content={'error': str(exc.detail), 'code': f'HTTP_{exc.status_code}'}, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # Never echo input values (especially passwords, OTPs or tokens).
        fields = [{'field': '.'.join(map(str, e['loc'][1:])), 'message': e['msg']} for e in exc.errors()]
        return JSONResponse(status_code=422, content={'error': 'Check the submitted fields.', 'code': 'VALIDATION_ERROR', 'fields': fields})

    @app.exception_handler(PoolTimeout)
    @app.exception_handler(psycopg.Error)
    async def database_error(request, exc):
        return JSONResponse(status_code=503, content={'error': 'Database temporarily unavailable. Please retry.', 'code': 'DATABASE_UNAVAILABLE'})

    @app.exception_handler(psycopg.errors.LockNotAvailable)
    @app.exception_handler(psycopg.errors.DeadlockDetected)
    @app.exception_handler(psycopg.errors.SerializationFailure)
    async def concurrency_error(request, exc):
        return JSONResponse(status_code=409, content={'error': 'This record is being updated. Refresh and retry the same submission.', 'code': 'RETRY_CONFLICT'})

    @app.middleware('http')
    async def private_responses(request, call_next):
        started = time.monotonic()
        response = await call_next(request)
        if request.url.path in ('/auth/login', '/me'):
            logging.getLogger('uvicorn.error').info('Auth trace: %s %s status=%s duration_ms=%s', request.method, request.url.path, response.status_code, round((time.monotonic() - started) * 1000))
        response.headers['Cache-Control'] = 'no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response

    async def forward(request, path, body=None):
        headers = {}
        if request.headers.get('authorization'):
            headers['Authorization'] = request.headers['authorization']
        try:
            response = await request.app.state.upstream.request(request.method, path, json=body, headers=headers)
            data = response.json()
        except (httpx.HTTPError, ValueError):
            raise HTTPException(503, 'Authentication or media service temporarily unavailable.') from None
        if response.is_error:
            raise HTTPException(response.status_code, data.get('error', 'Request failed.'))
        return JSONResponse(status_code=response.status_code, content=data, headers={'Cache-Control': 'no-store'})

    async def limited_json(request):
        data = bytearray()
        async for chunk in request.stream():
            data.extend(chunk)
            if len(data) > 12 * 1024 * 1024:
                raise HTTPException(413, 'Upload is too large.')
        try:
            return json.loads(data or b'{}')
        except ValueError:
            raise HTTPException(400, 'Invalid JSON.') from None

    @app.get('/health', tags=['System'])
    def health(conn=Depends(connection, scope='function')):
        conn.execute('SELECT 1')
        return {'ok': True}

    # These routes delegate to the existing service. FastAPI does not issue sessions,
    # send its own OTPs, hash passwords, or modify any provider authentication tables.
    @app.post('/auth/login', tags=['Existing authentication'])
    async def login(values: LoginInput, request: Request):
        return await forward(request, '/auth/login', values.model_dump())

    @app.post('/auth/register', tags=['Existing authentication'])
    async def register(values: RegistrationInput, request: Request):
        return await forward(request, '/auth/register', values.model_dump())

    @app.post('/auth/otp/request', tags=['Existing authentication'])
    async def request_otp(values: OtpRequestInput, request: Request):
        return await forward(request, '/auth/otp/request', values.model_dump())

    @app.post('/auth/otp/verify', tags=['Existing authentication'])
    async def verify(values: VerifyInput, request: Request):
        return await forward(request, '/auth/otp/verify', values.model_dump())

    @app.post('/auth/otp/resend', tags=['Existing authentication'])
    async def resend(values: ResendInput, request: Request):
        return await forward(request, '/auth/otp/resend', values.model_dump())

    @app.post('/auth/logout', tags=['Existing authentication'])
    async def logout(request: Request):
        return await forward(request, '/auth/logout', {})

    @app.post('/auth/password/request', tags=['Existing authentication'])
    async def request_password(values: PasswordSetupInput, request: Request, user=Depends(admin)):
        return await forward(request, '/auth/password/request', values.model_dump())

    @app.post('/auth/password/verify', tags=['Existing authentication'])
    async def verify_password(values: VerifyInput, request: Request, user=Depends(admin)):
        return await forward(request, '/auth/password/verify', values.model_dump())

    @app.get('/me', tags=['Profile'])
    def me(user=Depends(principal)):
        return profile(user)

    @app.get('/system/time', tags=['System'])
    def system_time(user=Depends(principal), conn=Depends(connection, scope='function')):
        return conn.execute('SELECT clock_timestamp() AS server_time').fetchone()

    @app.patch('/me', tags=['Profile'])
    def update_me(values: ProfileInput, user=Depends(principal), conn=Depends(connection, scope='function')):
        updates = values.model_dump(exclude_none=True)
        conn.execute('UPDATE marketplace.profiles SET name=%s,phone=%s WHERE user_id=%s', (values.name, updates.get('phone', user['phone']), user['user_id']))
        return profile({**user, **updates})

    @app.get('/seller/application', tags=['Seller applications'])
    def application(user=Depends(principal), conn=Depends(connection, scope='function')):
        result = conn.execute('SELECT * FROM marketplace.seller_applications WHERE user_id=%s', (user['user_id'],)).fetchone()
        return {'status': user['seller_status'], 'application': result}

    @app.post('/seller/application', tags=['Seller applications'])
    def submit(values: ApplicationInput, user=Depends(principal), conn=Depends(connection, scope='function')):
        # Serialize submissions for this account, including the first application.
        conn.execute('SELECT user_id FROM marketplace.profiles WHERE user_id=%s FOR UPDATE', (user['user_id'],))
        existing = conn.execute('SELECT * FROM marketplace.seller_applications WHERE user_id=%s', (user['user_id'],)).fetchone()
        if existing and existing['status'] in ('pending', 'approved'):
            conn.execute('''INSERT INTO marketplace.seller_payout_settings(seller_id,provider_id)
                VALUES(%s,'m17') ON CONFLICT(seller_id) DO NOTHING''', (user['user_id'],))
            return {'status': existing['status'], 'application': existing}
        application_id = existing['id'] if existing else uuid4()
        result = conn.execute('''INSERT INTO marketplace.seller_applications
            (id,user_id,business_name,phone,address,description) VALUES(%s,%s,%s,%s,%s,%s)
            ON CONFLICT(user_id) DO UPDATE SET business_name=EXCLUDED.business_name,phone=EXCLUDED.phone,
            address=EXCLUDED.address,description=EXCLUDED.description,status='pending',submitted_at=now(),updated_at=now(),
            reviewed_at=NULL,reviewed_by=NULL,review_reason='' RETURNING *''',
            (application_id, user['user_id'], values.business_name, values.phone, values.address, values.description)).fetchone()
        # The account phone is the payout destination. Seller onboarding defaults
        # to Orange Money; the seller can choose another supported wallet later.
        conn.execute('UPDATE marketplace.profiles SET phone=%s WHERE user_id=%s', (values.phone, user['user_id']))
        conn.execute('''INSERT INTO marketplace.seller_payout_settings(seller_id,provider_id)
            VALUES(%s,'m17') ON CONFLICT(seller_id) DO NOTHING''', (user['user_id'],))
        record_event(conn, user['user_id'], 'seller_application_submitted', application_id, {}, 'admin')
        return {'status': 'pending', 'application': result}

    @app.get('/admin/seller-applications/summary', tags=['Admin'], dependencies=[Depends(admin)])
    def seller_application_summary(conn=Depends(connection, scope='function')):
        counts = conn.execute('''SELECT count(*) AS total,
            count(*) FILTER (WHERE status='pending') AS pending,
            count(*) FILTER (WHERE status='approved') AS approved,
            count(*) FILTER (WHERE status='rejected') AS rejected
            FROM marketplace.seller_applications''').fetchone()
        return {key: int(value) for key, value in counts.items()}

    @app.get('/admin/seller-applications', tags=['Admin'], dependencies=[Depends(admin)])
    async def applications(request: Request, status: str | None = None, limit: int = 100, offset: int = 0, conn=Depends(connection, scope='function')):
        if status not in (None, 'pending', 'approved', 'rejected') or not 1 <= limit <= 200 or offset < 0:
            raise HTTPException(422, 'Invalid status or pagination.')
        rows = conn.execute('''SELECT a.*,p.name,p.email,p.photo AS photo_key FROM marketplace.seller_applications a
            JOIN marketplace.profiles p ON p.user_id=a.user_id WHERE (%s::text IS NULL OR a.status=%s)
            ORDER BY a.submitted_at DESC LIMIT %s OFFSET %s''', (status, status, limit, offset)).fetchall()
        from .seller_photos import with_seller_photos
        return await with_seller_photos(request, rows)

    @app.get('/admin/seller-applications/{application_id}', tags=['Admin'], dependencies=[Depends(admin)])
    async def details(request: Request, application_id: UUID, conn=Depends(connection, scope='function')):
        result = conn.execute('''SELECT a.*,p.name,p.email,p.photo AS photo_key FROM marketplace.seller_applications a
            JOIN marketplace.profiles p ON p.user_id=a.user_id WHERE a.id=%s''', (application_id,)).fetchone()
        if not result:
            raise HTTPException(404, 'Application not found.')
        from .seller_photos import with_seller_photos
        return (await with_seller_photos(request, [result]))[0]

    @app.post('/admin/seller-applications/{application_id}/review', tags=['Admin'])
    def review(application_id: UUID, values: ReviewInput, user=Depends(admin), conn=Depends(connection, scope='function')):
        if values.decision == 'rejected' and not values.reason:
            raise HTTPException(422, 'Give a reason for rejection.')
        result = conn.execute('SELECT * FROM marketplace.seller_applications WHERE id=%s FOR UPDATE', (application_id,)).fetchone()
        if not result:
            raise HTTPException(404, 'Application not found.')
        if result['user_id'] == user['user_id']:
            raise HTTPException(403, 'Another administrator must review your application.')
        if result['status'] != 'pending':
            raise HTTPException(409, 'This application has already been reviewed. Refresh the list.')
        result = conn.execute('''UPDATE marketplace.seller_applications SET status=%s,review_reason=%s,
            reviewed_by=%s,reviewed_at=now(),updated_at=now() WHERE id=%s RETURNING *''',
            (values.decision, values.reason, user['user_id'], application_id)).fetchone()
        record_event(conn, user['user_id'], 'seller_application_' + values.decision, application_id,
                     {'reason': values.reason}, 'user', result['user_id'])
        return result

    from .products import router as products_router
    app.include_router(products_router)

    @app.post('/uploads', tags=['Media'], dependencies=[Depends(principal)])
    async def uploads(request: Request):
        return await forward(request, '/uploads', await limited_json(request))

    @app.post('/profile/photo', tags=['Media'], dependencies=[Depends(principal)])
    async def photo(request: Request):
        return await forward(request, '/profile/photo', await limited_json(request))

    @app.get('/admin/overview', tags=['Admin'], dependencies=[Depends(admin)])
    def overview(summary_only: bool = False, conn=Depends(connection, scope='function')):
        counts = conn.execute('''SELECT (SELECT count(*) FROM marketplace.profiles) AS users,
            (SELECT count(*) FROM marketplace.products) AS products,
            (SELECT count(*) FROM marketplace.seller_applications WHERE status='pending') AS pending,
            (SELECT count(*) FROM marketplace.seller_applications WHERE status='approved') AS approved''').fetchone()
        stats = [
            {'label': 'Total Users', 'value': str(counts['users']), 'change': 'Stored accounts'},
            {'label': 'Total Products', 'value': str(counts['products']), 'change': 'Stored listings'},
            {'label': 'Pending Sellers', 'value': str(counts['pending']), 'change': 'Awaiting review'},
            {'label': 'Approved Sellers', 'value': str(counts['approved']), 'change': 'Approved applications'}]
        if summary_only:
            return {'stats': stats}
        events = conn.execute('''SELECT e.*,p.name FROM marketplace.activity_events e JOIN marketplace.profiles p
            ON p.user_id=e.actor_id ORDER BY e.created_at DESC LIMIT 25''').fetchall()
        growth = conn.execute('''SELECT to_char(m,'Mon') AS month, count(e.id)::int AS value
            FROM generate_series(date_trunc('month',now())-interval '11 months',date_trunc('month',now()),interval '1 month') m
            LEFT JOIN marketplace.activity_events e ON e.created_at >= m AND e.created_at < m + interval '1 month' GROUP BY m ORDER BY m''').fetchall()
        return {'stats': stats,
            'growth': growth,
            'activity': [{'id': str(e['id']), 'user': e['name'], 'action': e['kind'].replace('_', ' ').capitalize(),
                          'time': e['created_at'].isoformat(), 'section': 'Auctions' if 'auction' in e['kind'] else 'Orders' if ('order' in e['kind'] or 'dispute' in e['kind']) else 'Users' if 'account' in e['kind'] else 'Settings' if 'settings' in e['kind'] else 'Sellers', 'recordId': e['record_id']} for e in events]}

    @app.get('/admin/buyers', tags=['Admin'], dependencies=[Depends(admin)])
    async def buyer_records(request: Request, limit: int = Query(100, ge=1, le=200), offset: int = Query(0, ge=0), conn=Depends(connection, scope='function')):
        rows = conn.execute('''SELECT p.user_id AS id,p.name,p.email AS detail,p.photo AS photo_key,p.created_at,
            CASE WHEN r.blocked THEN 'Restricted' ELSE 'Active' END AS status,
            saved.address AS saved_address,saved.area AS saved_area,
            delivery.address AS order_address,delivery.area AS order_area,
            checkout.address AS checkout_address,checkout.area AS checkout_area
            FROM marketplace.profiles p
            LEFT JOIN marketplace.account_restrictions r ON r.user_id=p.user_id
            LEFT JOIN LATERAL (SELECT a.address,a.area FROM marketplace.addresses a
                WHERE a.user_id=p.user_id AND NOT a.archived AND NULLIF(btrim(a.address),'') IS NOT NULL
                ORDER BY a.is_default DESC,a.updated_at DESC,a.id LIMIT 1) saved ON true
            LEFT JOIN LATERAL (SELECT o.address->>'address' AS address,o.address->>'area' AS area FROM marketplace.orders o
                WHERE o.customer_id=p.user_id AND NULLIF(btrim(o.address->>'address'),'') IS NOT NULL
                ORDER BY o.created_at DESC,o.id DESC LIMIT 1) delivery ON true
            LEFT JOIN LATERAL (SELECT q.snapshot->'address'->>'address' AS address,q.snapshot->'address'->>'area' AS area
                FROM marketplace.delivery_quotes q WHERE q.customer_id=p.user_id
                AND NULLIF(btrim(q.snapshot->'address'->>'address'),'') IS NOT NULL
                ORDER BY q.created_at DESC,q.id DESC LIMIT 1) checkout ON true
            ORDER BY p.name LIMIT %s OFFSET %s''',(limit,offset)).fetchall()
        from .seller_photos import with_seller_photos
        return await with_seller_photos(request, rows)

    @app.get('/admin/buyers/summary', tags=['Admin'], dependencies=[Depends(admin)])
    def buyer_summary(conn=Depends(connection, scope='function')):
        row = conn.execute('''SELECT count(*) AS new_buyers
            FROM marketplace.profiles
            WHERE created_at >= (date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
              AND created_at < ((date_trunc('month', now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC')''').fetchone()
        return {'new_buyers': int(row['new_buyers'])}

    @app.get('/admin/records/{section}', tags=['Admin'], dependencies=[Depends(admin)])
    async def records(section: str, request: Request, limit:int=Query(100,ge=1,le=200), offset:int=Query(0,ge=0), conn=Depends(connection, scope='function')):
        if section == 'Users':
            rows = conn.execute("SELECT p.user_id AS id,p.name,p.email AS detail,p.photo AS photo_key,p.created_at,CASE WHEN r.blocked THEN 'Restricted' ELSE 'Active' END AS status FROM marketplace.profiles p LEFT JOIN marketplace.account_restrictions r ON r.user_id=p.user_id ORDER BY p.name LIMIT %s OFFSET %s",(limit,offset)).fetchall()
            from .seller_photos import with_seller_photos
            return await with_seller_photos(request, rows)
        if section == 'Products':
            return conn.execute("SELECT id,name,category AS detail,CASE WHEN stock>0 THEN 'Active' ELSE 'Out of stock' END AS status,price AS amount FROM marketplace.products ORDER BY created_at DESC LIMIT %s OFFSET %s",(limit,offset)).fetchall()
        if section == 'Admins':
            return conn.execute("SELECT p.user_id AS id,p.name,p.email AS detail,'Active' AS status FROM marketplace.profiles p JOIN marketplace.role_assignments r ON r.user_id=p.user_id WHERE r.role='admin' ORDER BY p.name,p.user_id LIMIT %s OFFSET %s",(limit,offset)).fetchall()
        if section == 'Auctions':
            return conn.execute("SELECT id,product_snapshot->>'name' AS name,status,ends_at::text AS detail,winning_amount AS amount FROM marketplace.auctions ORDER BY created_at DESC LIMIT %s OFFSET %s",(limit,offset)).fetchall()
        if section == 'Orders':
            return conn.execute("SELECT id,id::text AS name,payment_status AS detail,status,total AS amount FROM marketplace.orders ORDER BY created_at DESC LIMIT %s OFFSET %s",(limit,offset)).fetchall()
        if section == 'Commissions':
            return conn.execute("SELECT order_id::text||':'||seller_id AS id,seller_name AS name,'Platform fee' AS detail,status,CASE WHEN status='cancelled' THEN 0 ELSE commission END AS amount FROM marketplace.order_sellers ORDER BY order_id DESC LIMIT %s OFFSET %s",(limit,offset)).fetchall()
        raise HTTPException(404, 'Unknown record section.')

    def notification_rows(conn, user, audience, limit, offset):
        return conn.execute('''SELECT n.*,r.read_at FROM marketplace.notifications n
            LEFT JOIN marketplace.notification_reads r ON r.notification_id=n.id AND r.user_id=%s
            WHERE n.audience=%s AND (n.recipient_id IS NULL OR n.recipient_id=%s)
            ORDER BY n.created_at DESC,n.id LIMIT %s OFFSET %s''', (user['user_id'], audience, user['user_id'],limit,offset)).fetchall()

    @app.get('/admin/notifications', tags=['Admin'])
    def admin_notifications(limit:int=Query(100,ge=1,le=100),offset:int=Query(0,ge=0),unread_only:bool=False,user=Depends(admin), conn=Depends(connection, scope='function')):
        if unread_only:
            return conn.execute('''SELECT n.*,NULL::timestamptz AS read_at FROM marketplace.notifications n
                WHERE n.audience='admin' AND (n.recipient_id IS NULL OR n.recipient_id=%s)
                AND NOT EXISTS (SELECT 1 FROM marketplace.notification_reads r
                    WHERE r.notification_id=n.id AND r.user_id=%s)
                ORDER BY n.created_at DESC,n.id LIMIT %s OFFSET %s''', (user['user_id'],user['user_id'],limit,offset)).fetchall()
        return notification_rows(conn, user, 'admin',limit,offset)

    @app.get('/me/notifications', tags=['Profile'])
    def notifications(limit:int=Query(100,ge=1,le=100),offset:int=Query(0,ge=0),user=Depends(principal), conn=Depends(connection, scope='function')):
        return notification_rows(conn, user, 'user',limit,offset)

    @app.get('/me/notifications/unread-count', tags=['Profile'])
    def unread_notifications(user=Depends(principal), conn=Depends(connection, scope='function')):
        return conn.execute('''SELECT count(*) AS count FROM marketplace.notifications n
            WHERE n.audience='user' AND n.recipient_id=%s
            AND NOT EXISTS (SELECT 1 FROM marketplace.notification_reads r
                WHERE r.notification_id=n.id AND r.user_id=%s)''',
            (user['user_id'], user['user_id'])).fetchone()

    @app.post('/me/notifications/{notification_id}/read', tags=['Profile'])
    def read_notification(notification_id: UUID, user=Depends(principal), conn=Depends(connection, scope='function')):
        result = conn.execute('''SELECT id FROM marketplace.notifications WHERE id=%s AND
            ((audience='user' AND recipient_id=%s) OR (audience='admin' AND %s))''',
            (notification_id, user['user_id'], user['is_admin'])).fetchone()
        if not result:
            raise HTTPException(404, 'Notification not found.')
        conn.execute('INSERT INTO marketplace.notification_reads(notification_id,user_id) VALUES(%s,%s) ON CONFLICT DO NOTHING', (notification_id, user['user_id']))
        return {'ok': True}

    from .commerce import router as commerce_router
    app.include_router(commerce_router)
    from .payments import router as payments_router
    app.include_router(payments_router)
    from .platform import router as platform_router
    from .auctions import router as auctions_router
    app.include_router(platform_router)
    app.include_router(auctions_router)

    return app


app = create_app()
