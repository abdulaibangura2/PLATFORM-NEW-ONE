from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi import HTTPException
from app import commerce


class PolicyConnection:
    def __init__(self, policy=None):
        self.policy = policy

    def execute(self, sql):
        return self

    def fetchone(self):
        return self.policy


def test_saved_listing_fees_and_revalidation(monkeypatch):
    rows = []
    for price, fee, quantity in [('10.01', '3.25', 2), ('7.75', '0.00', 1)]:
        rows.append(dict(id=uuid4(), seller_id=str(uuid4()), seller_name='Seller',
            name='Item', description='Description', category='Books', condition='New',
            location='Bo', images=[], listing_type='sale', status='published', stock=5,
            price=Decimal(price), delivery_fee=Decimal(fee), cart_quantity=quantity))
    monkeypatch.setattr(commerce, 'cart_rows', lambda *args: rows)
    address = commerce.Address(name='Test Buyer', address='10 Test Road', area='extension', phone='+23276000000')
    conn = PolicyConnection()
    assert commerce.delivery_areas(user={}, conn=conn) == {
        'configured': True, 'source': 'seller_fees', 'zones': []}
    quote, fingerprint = commerce.calculate(conn, 'buyer', address)
    assert quote['subtotal'] == '27.77'
    assert quote['delivery_fee'] == '6.50'
    assert quote['delivery_discount'] == '0.00'
    assert quote['total'] == '34.27'
    assert commerce.calculate(conn, 'buyer', address)[1] == fingerprint
    rows[0]['cart_quantity'] = 3
    increased, _ = commerce.calculate(conn, 'buyer', address)
    assert increased['delivery_fee'] == '9.75'
    assert increased['total'] == '47.53'
    rows[0]['cart_quantity'] = 1
    decreased, _ = commerce.calculate(conn, 'buyer', address)
    assert decreased['delivery_fee'] == '3.25'
    assert decreased['total'] == '21.01'
    rows[0]['cart_quantity'] = 2
    rows[0]['delivery_fee'] = Decimal('4.25')
    assert commerce.calculate(conn, 'buyer', address)[1] != fingerprint
    selected, _ = commerce.calculate(conn, 'buyer', address, selection=rows[0]['id'])
    assert selected['item_count'] == 1
    assert selected['delivery_fee'] == '4.25'
    assert selected['total'] == '14.26'


def test_explicitly_disabled_policy_is_respected():
    conn = PolicyConnection({'active': False, 'zones': []})
    assert commerce.delivery_areas(user={}, conn=conn)['configured'] is False
    with pytest.raises(HTTPException) as error:
        commerce.calculate(conn, 'buyer', None)
    assert error.value.status_code == 503
