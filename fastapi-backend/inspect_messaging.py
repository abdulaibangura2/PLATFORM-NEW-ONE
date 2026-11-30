"""Read-only messaging diagnostics; never prints tokens, contacts or message bodies."""
import json
import psycopg
from psycopg.rows import dict_row
from app.config import Settings

with psycopg.connect(Settings().connection_string(), row_factory=dict_row) as conn:
    conn.execute('SET TRANSACTION READ ONLY')
    counts = conn.execute('''SELECT
        (SELECT count(*) FROM marketplace.conversations) AS conversations,
        (SELECT count(*) FROM marketplace.messages) AS messages''').fetchone()
    rows = conn.execute('''SELECT c.id, buyer.name AS customer, owner.name AS seller,
        COALESCE(a.status,'not_submitted') AS seller_status,
        CASE WHEN c.product_id IS NULL THEN NULL ELSE p.seller_id=c.seller_id END AS matches_product_owner,
        (SELECT count(*) FROM marketplace.messages m WHERE m.conversation_id=c.id) AS message_count,
        (SELECT max(created_at) FROM marketplace.messages m WHERE m.conversation_id=c.id) AS last_message_at
        FROM marketplace.conversations c
        JOIN marketplace.profiles buyer ON buyer.user_id=c.customer_id
        JOIN marketplace.profiles owner ON owner.user_id=c.seller_id
        LEFT JOIN marketplace.seller_applications a ON a.user_id=c.seller_id
        LEFT JOIN marketplace.products p ON p.id=c.product_id
        ORDER BY c.updated_at DESC LIMIT 10''').fetchall()
    print(json.dumps({'counts':counts,'recent_conversations':rows},default=str))
