import hashlib
import re
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from .db import connection

bearer = HTTPBearer(auto_error=False, description='Existing marketplace opaque session token returned after Neon OTP verification/login. Not a PostgreSQL credential or a Neon JWT.')


def principal(request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer), conn=Depends(connection, scope='function')):
    if not credentials or not re.fullmatch(r'[a-f0-9]{64}', credentials.credentials):
        raise HTTPException(401, 'Please sign in.', headers={'WWW-Authenticate': 'Bearer'})
    token_hash = hashlib.sha256(credentials.credentials.encode()).hexdigest()
    user = conn.execute('''
        SELECT p.user_id,p.name,p.email,p.phone,p.business_name,
               COALESCE(a.status,'not_submitted') AS seller_status,
               EXISTS(SELECT 1 FROM marketplace.role_assignments r
                      WHERE r.user_id=p.user_id AND r.role='admin') AS is_admin
        FROM marketplace.sessions s JOIN marketplace.profiles p ON p.user_id=s.user_id
        JOIN neon_auth."user" u ON u.id::text=p.user_id
        LEFT JOIN marketplace.seller_applications a ON a.user_id=p.user_id
        WHERE s.token_hash=%s AND s.expires_at>now() AND s.otp_verified=true
          AND (u.banned IS NOT TRUE OR u."banExpires"<now())
    ''', (token_hash,)).fetchone()
    if not user:
        raise HTTPException(401, 'Session expired. Please sign in again.', headers={'WWW-Authenticate': 'Bearer'})
    restricted = conn.execute('SELECT blocked FROM marketplace.account_restrictions WHERE user_id=%s', (user['user_id'],)).fetchone()
    if restricted and restricted['blocked'] and not (request.method == 'GET' and request.url.path in ('/me', '/seller/application')):
        raise HTTPException(403, 'This account is restricted. Contact support.')
    settings = conn.execute('SELECT maintenance_mode FROM marketplace.platform_settings WHERE id=true').fetchone()
    if settings and settings['maintenance_mode'] and not user['is_admin'] and request.method != 'GET':
        raise HTTPException(503, 'The marketplace is temporarily in maintenance mode.')
    user['account_restricted']=bool(restricted and restricted['blocked'])
    # Neither request bodies nor the client-selected session account_role grant permission.
    return user


def admin(user=Depends(principal)):
    if not user['is_admin']:
        raise HTTPException(403, 'Administrator access required.')
    return user


def seller(user=Depends(principal)):
    if user['seller_status'] != 'approved':
        raise HTTPException(403, 'An approved seller application is required.')
    return user


def profile(user):
    return {**user, 'role': 'admin' if user['is_admin'] else 'seller' if user['seller_status'] == 'approved' else 'customer'}
