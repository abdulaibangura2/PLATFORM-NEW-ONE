import asyncio
from uuid import uuid4
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from app.auth import admin
from app.platform import monitor
from app import products


def test_non_admin_cannot_monitor():
    with pytest.raises(HTTPException) as error:
        admin({'is_admin': False})
    assert error.value.status_code == 403


def test_avatar_failure_does_not_hide_admin_conversations(monkeypatch):
    row = dict(id=uuid4(), customer_id='customer', seller_id='seller',
        customer_name='Buyer', seller_name='Merchant', subject='Product',
        last_message='Available?', seller_available=True,
        customer_role='customer', seller_role='seller',
        customer_photo_key='photo', seller_photo_key=None)
    class Connection:
        def execute(self, query, params):
            self.params = params
            return self
        def fetchall(self):
            return [row]
    async def unavailable(*args):
        raise HTTPException(503, 'Storage unavailable')
    monkeypatch.setattr(products, 'media', unavailable)
    conn = Connection()
    result = asyncio.run(monitor(SimpleNamespace(), limit=24, offset=24,
        q=' older message ', user={'user_id':'admin'}, conn=conn))
    assert len(result) == 1
    assert result[0]['customer_photo'] == ''
    assert result[0]['last_message'] == 'Available?'
    assert conn.params == ('older message', 'older message', 'older message', 24, 24)
