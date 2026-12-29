"""Monime API adapter. Never expose provider errors or credentials to clients."""
import base64
import hashlib
import hmac
import time
from decimal import Decimal, ROUND_CEILING, ROUND_HALF_UP
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException

CENT = Decimal('.01')


def cents(value):
    return int(Decimal(str(value)) * 100)


def rounded(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def fee(amount, percent, tax, fixed=Decimal(0)):
    base = rounded(amount * percent / 100 + fixed)
    return base + rounded(base * tax / 100)


def price_payment(groups, settings):
    allocations = []
    for group in groups:
        subtotal = Decimal(str(group['subtotal']))
        delivery = Decimal(str(group['delivery_fee'])) - Decimal(str(group['delivery_discount']))
        # Delivery is retained by the admin account; seller payout is product sales only.
        payout = subtotal
        allocations.append({
            'seller_id': group['seller_id'], 'amount': str(rounded(payout)),
            'delivery_admin_amount': str(rounded(delivery)),
            'platform_fee': str(rounded(subtotal * settings.platform_buyer_fee_percent / 100)),
            'payout_fee': str(fee(payout, settings.monime_payout_percent,
                                  settings.monime_fee_tax_percent, settings.monime_payout_fixed)),
        })
    product_total = sum((Decimal(a['amount']) for a in allocations), Decimal(0))
    delivery_total = sum((Decimal(a['delivery_admin_amount']) for a in allocations), Decimal(0))
    base = product_total + delivery_total
    platform = sum((Decimal(a['platform_fee']) for a in allocations), Decimal(0))
    payout_fees = sum((Decimal(a['payout_fee']) for a in allocations), Decimal(0))
    net = base + platform + payout_fees
    rate = settings.monime_collection_percent / 100 * (1 + settings.monime_fee_tax_percent / 100)
    if not 0 <= rate < 1 or net <= 0:
        raise HTTPException(422, 'This order cannot be paid.')
    gross = (net / (1-rate)).quantize(CENT, rounding=ROUND_CEILING)
    # Account for separate rounding of fee and tax at the provider.
    while gross - fee(gross, settings.monime_collection_percent, settings.monime_fee_tax_percent) < net:
        gross += CENT
    return {'currency': 'SLE', 'order_amount': str(rounded(base)),
            'platform_fee': str(rounded(platform)), 'payout_fee': str(rounded(payout_fees)),
            'collection_fee': str(rounded(gross-net)), 'total': str(gross),
            'platform_fee_percent': str(settings.platform_buyer_fee_percent),
            'allocations': allocations}


def normalize_phone(value):
    import re
    phone = re.sub(r'[\s()-]', '', value or '')
    if re.fullmatch(r'0\d{8}', phone):
        phone = '+232' + phone[1:]
    elif re.fullmatch(r'\d{8}', phone):
        phone = '+232' + phone
    elif re.fullmatch(r'232\d{8}', phone):
        phone = '+' + phone
    if not re.fullmatch(r'\+232\d{8}', phone):
        raise HTTPException(409, 'A seller must update their registered mobile-money phone number before checkout.')
    return phone


def public_breakdown(value):
    return {k: v for k, v in value.items() if k != 'allocations'}


class Monime:
    def __init__(self, settings, transport=None):
        self.settings = settings
        self.transport = transport

    def call(self, method, path, payload=None, key=None):
        if not self.settings.monime_access_token.get_secret_value() or not self.settings.monime_space_id:
            raise HTTPException(503, 'Monime payment credentials are not configured.')
        headers = {'Authorization': 'Bearer ' + self.settings.monime_access_token.get_secret_value(),
                   'Monime-Space-Id': self.settings.monime_space_id, 'Monime-Version': 'caph.2025-08-23'}
        if key:
            headers['Idempotency-Key'] = str(key)
        try:
            with httpx.Client(base_url='https://api.monime.io/v1/', headers=headers,
                              timeout=20, trust_env=False, follow_redirects=False, transport=self.transport) as client:
                response = client.request(method, path, json=payload) if payload is not None else client.request(method, path)
                response.raise_for_status()
                body = response.json()
                if body.get('success') is not True or not isinstance(body.get('result'), (dict, list)):
                    raise ValueError('Invalid response')
                return body['result']
        except httpx.HTTPStatusError as exc:
            # Keep provider failures actionable without exposing credentials or raw
            # response bodies. Monime commonly returns a structured error code.
            code = None
            try:
                body = exc.response.json()
                error = body.get('error') or body.get('result') or body
                if isinstance(error, dict):
                    code = error.get('code') or error.get('type')
            except (ValueError, TypeError):
                pass
            detail = f' ({code})' if isinstance(code, str) and code else ''
            raise HTTPException(502, f'Monime rejected this request{detail}. The withdrawal reference was saved; check its status before retrying.') from None
        except (httpx.HTTPError, ValueError, TypeError):
            raise HTTPException(502, 'Monime could not be reached or returned an invalid response. The withdrawal reference was saved; check its status before retrying.') from None


def checkout_url(value):
    parsed = urlsplit(value or '')
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or not (
            parsed.hostname == 'monime.io' or parsed.hostname.endswith('.monime.io')):
        raise HTTPException(502, 'Monime returned an invalid checkout link.')
    return value


def verify_webhook(body, signature, secret, now=None):
    if not secret:
        raise HTTPException(503, 'Webhook verification is not configured.')
    try:
        parts = dict(part.strip().split('=', 1) for part in signature.split(','))
        timestamp = parts['t']
        if abs((time.time() if now is None else now) - int(timestamp)) > 300:
            raise ValueError('Expired')
        received = base64.b64decode(parts['v1'], validate=True)
        expected = hmac.new(secret.encode(), timestamp.encode() + b'_' + body, hashlib.sha256).digest()
        if not hmac.compare_digest(received, expected):
            raise ValueError('Invalid')
    except (ValueError, KeyError, TypeError):
        raise HTTPException(401, 'Invalid Monime webhook signature.') from None
