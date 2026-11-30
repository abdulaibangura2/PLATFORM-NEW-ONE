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


def test_ssl_cors_and_openapi():
    settings = Settings(database_url='postgresql://test:test@localhost/test?sslmode=require')
    assert 'sslmode=verify-full' in settings.connection_string()
    with pytest.raises(ValueError):
        Settings(database_url='postgresql://test:test@localhost/test?sslmode=disable').connection_string()
    with pytest.raises(ValueError):
        Settings(database_url='postgresql://test:test@localhost/test', admin_origins='*').origins()
    app = create_app(settings=settings, pool=object())
    schema = app.openapi()
    assert '/seller/application' in schema['paths']
    assert schema['paths']['/admin/overview']['get']['security'] == [{'HTTPBearer': []}]
    assert '/admin/buyers' in schema['paths']
    assert schema['paths']['/admin/buyers']['get']['security'] == [{'HTTPBearer': []}]


def test_request_validation_and_no_password_echo():
    app = create_app(Settings(database_url='postgresql://test:test@localhost/test'), pool=object(),
                     transport=httpx.MockTransport(lambda r: httpx.Response(200, json={})))
    with TestClient(app) as client:
        response = client.post('/auth/login', json={'email': 'example@example.com', 'password': 'secret-value', 'role': 'admin'})
        assert response.status_code == 422
        assert 'secret-value' not in response.text
        response = client.options('/auth/login', headers={'Origin': 'http://localhost:5173', 'Access-Control-Request-Method': 'POST'})
        assert response.headers['access-control-allow-origin'] == 'http://localhost:5173'
        denied = client.options('/auth/login', headers={'Origin': 'https://evil.invalid', 'Access-Control-Request-Method': 'POST'})
        assert denied.status_code == 400


@pytest.fixture
def live_flow():
    if os.environ.get('RUN_DB_TESTS') != '1':
        pytest.skip('Set RUN_DB_TESTS=1 for transaction-rollback Neon integration tests')
    settings = Settings()
    conn = psycopg.connect(settings.connection_string(), row_factory=dict_row)
    try:
        # Only use existing identities. No writes to neon_auth, no real email/OTP sent.
        users = conn.execute('''SELECT p.user_id,p.email FROM marketplace.profiles p
            JOIN neon_auth."user" u ON u.id::text=p.user_id
            WHERE u.banned IS NOT TRUE AND NOT EXISTS(SELECT 1 FROM marketplace.seller_applications a WHERE a.user_id=p.user_id)
            AND NOT EXISTS(SELECT 1 FROM marketplace.role_assignments r WHERE r.user_id=p.user_id) LIMIT 2''').fetchall()
        admin = conn.execute("SELECT user_id FROM marketplace.role_assignments WHERE role='admin' LIMIT 1").fetchone()
        if len(users) < 2 or not admin:
            pytest.skip('Need two existing non-admin identities without applications and one CLI-provisioned admin')
        tokens = {}

        def add_session(user_id, verified=True, expires="now()+interval '1 hour'"):
            token = uuid4().hex + uuid4().hex
            # expires is a test-only constant, never request input.
            conn.execute(f'INSERT INTO marketplace.sessions(token_hash,user_id,expires_at,otp_verified,account_role) VALUES(%s,%s,{expires},%s,%s)',
                         (hashlib.sha256(token.encode()).hexdigest(), user_id, verified, 'seller'))
            return token

        tokens['admin'] = add_session(admin['user_id'])
        tokens['customer'] = add_session(users[1]['user_id'])
        calls = []

        def upstream(request):
            calls.append(request.url.path)
            if request.url.path == '/auth/register':
                return httpx.Response(200, json={'otpRequired': True, 'challengeId': 'a'*64, 'email': users[0]['email']})
            if request.url.path == '/auth/otp/verify':
                # Mock only the existing OTP-service boundary; all API SQL below is real.
                tokens['seller'] = add_session(users[0]['user_id'])
                return httpx.Response(200, json={'token': tokens['seller'], 'profile': {'email': users[0]['email']}})
            if request.url.path == '/media/resolve':
                import json
                return httpx.Response(200,json={k:'https://storage.example.invalid/photo' for k in json.loads(request.content)['keys']})
            if request.url.path in ('/seller/products', '/products'):
                return httpx.Response(200 if request.method == 'GET' else 201, json=[] if request.method == 'GET' else {'id': str(uuid4())})
            return httpx.Response(404, json={'error': 'Unknown test upstream route'})

        app = create_app(settings, pool=object(), transport=httpx.MockTransport(upstream))
        def override_connection():
            yield conn
        app.dependency_overrides[connection] = override_connection
        with TestClient(app) as client:
            yield client, conn, users, tokens, calls, add_session
    finally:
        # Every session, application, review, notification and test event is rolled back.
        conn.rollback()
        conn.close()


def headers(token):
    return {'Authorization': f'Bearer {token}'}


def test_complete_approval_and_permissions(live_flow):
    client, conn, users, tokens, calls, add_session = live_flow
    assert client.get('/me').status_code == 401
    assert client.get('/me', headers=headers('invalid')).status_code == 401
    assert client.get('/me', headers=headers(add_session(users[0]['user_id'], verified=False))).status_code == 401
    assert client.get('/me', headers=headers(add_session(users[0]['user_id'], expires="now()-interval '1 hour'"))).status_code == 401
    registration = client.post('/auth/register', json={'name': 'Integration test', 'email': users[0]['email'], 'password': 'test-only-password', 'role': 'seller'})
    assert registration.status_code == 200
    assert registration.json()['otpRequired'] is True
    verify = client.post('/auth/otp/verify', json={'challengeId': registration.json()['challengeId'], 'otp': '123456'})
    assert verify.status_code == 200
    seller_headers = headers(verify.json()['token'])
    customer_headers = headers(tokens['customer'])
    admin_headers = headers(tokens['admin'])
    assert client.get('/me', headers=customer_headers).json()['role'] == 'customer'
    assert client.get('/products', headers=customer_headers).status_code == 200
    assert client.get('/seller/products', headers=seller_headers).status_code == 403
    assert client.post('/products', headers=customer_headers, json={}).status_code == 403
    payload = {'business_name': 'Rollback integration business', 'phone': '+23276000000'}
    assert client.post('/seller/application', headers=seller_headers, json={**payload, 'status': 'approved'}).status_code == 422
    application = client.post('/seller/application', headers=seller_headers, json=payload)
    assert application.status_code == 200
    application_id = application.json()['application']['id']
    assert application.json()['status'] == 'pending'
    assert client.get('/seller/application', headers=seller_headers).json()['status'] == 'pending'
    assert client.post('/seller/application', headers=seller_headers, json=payload).json()['application']['id'] == application_id
    for auth in (seller_headers, customer_headers):
        assert client.get('/admin/seller-applications', headers=auth).status_code == 403
        assert client.get('/admin/overview', headers=auth).status_code == 403
        assert client.get('/admin/notifications', headers=auth).status_code == 403
        assert client.get(f'/admin/seller-applications/{application_id}', headers=auth).status_code == 403
        assert client.post(f'/admin/seller-applications/{application_id}/review', headers=auth, json={'decision': 'approved'}).status_code == 403
        assert client.patch('/me', headers=auth, json={'name':'Test','role':'admin'}).status_code == 422
    rows = client.get('/admin/seller-applications?status=pending', headers=admin_headers).json()
    assert any(row['id'] == application_id for row in rows)
    detail = client.get(f'/admin/seller-applications/{application_id}', headers=admin_headers)
    assert detail.json()['business_name'] == payload['business_name']
    before = client.get('/admin/overview', headers=admin_headers).json()
    assert before['activity'][0]['recordId'] == application_id
    notices = client.get('/admin/notifications', headers=admin_headers).json()
    assert any(n['event_id'] for n in notices)
    assert client.post(f'/admin/seller-applications/{application_id}/review', headers=admin_headers, json={'decision': 'approved'}).status_code == 200
    assert client.post(f'/admin/seller-applications/{application_id}/review', headers=admin_headers, json={'decision': 'rejected', 'reason':'Duplicate'}).status_code == 409
    assert client.get('/seller/application', headers=seller_headers).json()['status'] == 'approved'
    assert client.get('/me', headers=seller_headers).json()['role'] == 'seller'
    assert client.get('/seller/products', headers=seller_headers).status_code == 200
    assert client.get('/admin/overview', headers=seller_headers).status_code == 403
    assert client.post('/products', headers=seller_headers, json={}).status_code == 422
    notices = client.get('/me/notifications', headers=seller_headers).json()
    assert any(n['title'] == 'Seller application approved' for n in notices)
    notice_id = notices[0]['id']
    assert client.post(f'/me/notifications/{notice_id}/read', headers=customer_headers).status_code == 404
    assert client.post(f'/me/notifications/{notice_id}/read', headers=seller_headers).status_code == 200
    assert client.get('/me/notifications', headers=seller_headers).json()[0]['read_at']
    # Pending second account: rejection, reason visibility and resubmission.
    second = client.post('/seller/application', headers=customer_headers, json=payload).json()['application']['id']
    assert client.post(f'/admin/seller-applications/{second}/review', headers=admin_headers, json={'decision':'rejected'}).status_code == 422
    assert client.post(f'/admin/seller-applications/{second}/review', headers=admin_headers, json={'decision':'rejected','reason':'Provide business details'}).status_code == 200
    assert client.get('/seller/application', headers=customer_headers).json()['application']['review_reason'] == 'Provide business details'
    assert client.get('/seller/products', headers=customer_headers).status_code == 403
    assert client.post('/seller/application', headers=customer_headers, json=payload).json()['status'] == 'pending'
    old_phone = client.get('/me', headers=customer_headers).json()['phone']
    changed = client.patch('/me', headers=customer_headers, json={'name': 'Rollback test name'})
    assert changed.status_code == 200 and changed.json()['phone'] == old_phone
    assert changed.json()['is_admin'] is False
    own = client.post('/seller/application', headers=admin_headers, json=payload).json()['application']['id']
    assert client.post(f'/admin/seller-applications/{own}/review', headers=admin_headers, json={'decision': 'approved'}).status_code == 403
    assert '/auth/register' in calls and '/auth/otp/verify' in calls
    # Revocation is immediately respected; this only deletes our rollback-only test session.
    conn.execute('DELETE FROM marketplace.sessions WHERE token_hash=%s', (hashlib.sha256(tokens['seller'].encode()).hexdigest(),))
    assert client.get('/me', headers=seller_headers).status_code == 401


def test_overview_summary_does_not_query_activity():
    from app.auth import admin

    class CountsConnection:
        def execute(self, sql):
            assert 'activity_events' not in sql
            return self

        def fetchone(self):
            return dict(users=4, products=2, pending=1, approved=0)

    app = create_app(Settings(database_url='postgresql://test:test@localhost/test'), pool=object())
    app.dependency_overrides[admin] = lambda: {'is_admin': True}
    app.dependency_overrides[connection] = lambda: CountsConnection()
    with TestClient(app) as client:
        result = client.get('/admin/overview?summary_only=true')
    assert result.status_code == 200
    assert list(result.json()) == ['stats']
    assert [item['value'] for item in result.json()['stats']] == ['4', '2', '1', '0']
