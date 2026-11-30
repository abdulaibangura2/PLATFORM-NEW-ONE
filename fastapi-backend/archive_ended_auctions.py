"""Archive ended auctions using the existing transaction-safe lifecycle."""
import argparse
import json
import psycopg
from psycopg.rows import dict_row
from app.config import Settings
from app.auctions import delete_ended


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    with psycopg.connect(Settings().connection_string(), row_factory=dict_row) as conn:
        conn.execute("SET LOCAL statement_timeout = '30s'")
        conn.execute("SET LOCAL lock_timeout = '5s'")
        rows = conn.execute("SELECT id,seller_id,status FROM marketplace.auctions WHERE deleted_at IS NULL AND status IN ('published','hidden','closed') AND ends_at<=clock_timestamp() ORDER BY id FOR UPDATE").fetchall()
        print(json.dumps({'ended_auctions':len(rows), 'needs_closing':sum(r['status']!='closed' for r in rows)}))
        if args.apply:
            for row in rows:
                delete_ended(row['id'], {'user_id':row['seller_id']}, conn)
    if args.apply:
        print(json.dumps({'archived':len(rows), 'committed':True}))


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(json.dumps({'error_type':type(exc).__name__, 'sqlstate':getattr(exc,'sqlstate',None), 'committed':False}))
        raise SystemExit(1)
