from uuid import uuid4
from app.events import event


class Connection:
    def __init__(self):
        self.calls = []

    def execute(self, sql, params=None):
        self.calls.append((sql, params))
        return self

    def fetchone(self):
        return {'role': 'seller'}


def test_auction_created_notifies_admin_and_all_customers_with_same_target():
    conn = Connection()
    target = {'auction_id': str(uuid4()), 'product_name': 'Test item'}
    event(conn, 'seller-id', 'auction_created', uuid4(), target=target)
    notices = [(sql, params) for sql, params in conn.calls if 'INSERT INTO marketplace.notifications' in sql]
    assert len(notices) == 2
    admin = notices[0][1]
    assert admin[2] == 'admin'
    assert admin[5].obj['auction_id'] == target['auction_id']
    sql, buyers = notices[1]
    assert "WHERE role='customer'" in sql
    assert "gen_random_uuid(),user_id,'user'" in sql
    assert buyers[0] == admin[3]
    assert buyers[2].obj == target


def test_other_events_do_not_broadcast_to_buyers():
    conn = Connection()
    event(conn, 'seller-id', 'auction_bid', uuid4(), recipient='owner-id')
    assert not any("WHERE role='customer'" in sql for sql, _ in conn.calls)
    assert sum('INSERT INTO marketplace.notifications' in sql for sql, _ in conn.calls) == 2
