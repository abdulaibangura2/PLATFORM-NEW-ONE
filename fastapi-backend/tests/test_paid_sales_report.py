import sqlite3
from app.platform import report


def test_paid_sales_scoping_and_payment_updates():
    db = sqlite3.connect(':memory:')
    db.row_factory = sqlite3.Row
    db.execute("ATTACH DATABASE ':memory:' AS marketplace")
    db.create_function('clock_timestamp', 0, lambda: '2026-12-04')
    db.executescript("""
        CREATE TABLE marketplace.orders(id TEXT, payment_status TEXT, status TEXT);
        CREATE TABLE marketplace.order_sellers(order_id TEXT, seller_id TEXT, status TEXT, subtotal NUMERIC, delivery_fee NUMERIC, delivery_discount NUMERIC, commission NUMERIC, seller_earnings NUMERIC);
        CREATE TABLE marketplace.products(status TEXT, seller_id TEXT);
        CREATE TABLE marketplace.auctions(status TEXT, starts_at TEXT, ends_at TEXT, seller_id TEXT);
        CREATE TABLE marketplace.disputes(status TEXT, seller_id TEXT);
        INSERT INTO marketplace.orders VALUES ('shared','paid','processing'),('unpaid','unpaid','pending_payment'),('cancelled','paid','cancelled');
        INSERT INTO marketplace.order_sellers VALUES
          ('shared','a','processing',123.45,10,2,6.17,117.28),('shared','b','processing',20,5,0,1,19),
          ('shared','a','cancelled',999,10,0,49.95,949.05),('unpaid','a','pending_payment',500,10,0,25,475),
          ('cancelled','a','cancelled',800,10,0,40,760);
    """)
    class Connection:
        def execute(self, sql, params=()):
            cursor = db.execute(sql.replace('%s','?'), params)
            class Result:
                def fetchone(self):
                    return dict(cursor.fetchone())
            return Result()
    conn = Connection()
    try:
        assert report(conn,'a')['paid_revenue'] == '123.45'
        assert report(conn,'a')['paid_commission'] == '6.17'
        assert report(conn,'a')['paid_delivery_fees'] == '8.00'
        assert report(conn,'b')['paid_revenue'] == '20.00'
        assert report(conn,'empty')['paid_revenue'] == '0.00'
        assert report(conn)['paid_revenue'] == '143.45'
        assert report(conn)['paid_delivery_fees'] == '13.00'
        db.execute("UPDATE marketplace.orders SET payment_status='paid',status='processing' WHERE id='unpaid'")
        db.execute("UPDATE marketplace.order_sellers SET status='processing' WHERE order_id='unpaid'")
        assert report(conn,'a')['paid_revenue'] == '623.45'
        assert report(conn,'a')['paid_revenue'] == '623.45'
    finally:
        db.close()
