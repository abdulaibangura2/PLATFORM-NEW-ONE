import psycopg
from app.config import Settings
with psycopg.connect(Settings().connection_string()) as c:
    print(c.execute("select id,payment_status,delivery_fee,total from marketplace.orders where payment_status='paid' order by paid_at desc").fetchall())
