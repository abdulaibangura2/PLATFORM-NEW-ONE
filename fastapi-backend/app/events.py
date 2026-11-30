from uuid import uuid4
from psycopg.types.json import Jsonb


def event(conn, actor, kind, record, recipient=None, target=None):
    eid = uuid4()
    conn.execute('INSERT INTO marketplace.activity_events(id,actor_id,kind,record_id) VALUES(%s,%s,%s,%s)', (eid, actor, kind, str(record)))
    title = kind.replace('_', ' ').capitalize()
    actor_row = conn.execute('SELECT role FROM marketplace.profiles WHERE user_id=%s', (actor,)).fetchone()
    actor_role = actor_row['role'] if actor_row else ''
    if actor_role in ('customer', 'seller'):
        admin_target = {**(target or {}), 'actor_id': str(actor), 'actor_role': actor_role}
        conn.execute('INSERT INTO marketplace.notifications(id,recipient_id,audience,event_id,title,target) VALUES(%s,%s,%s,%s,%s,%s)',
                     (uuid4(), None, 'admin', eid, title, Jsonb(admin_target)))
    if recipient:
        conn.execute('INSERT INTO marketplace.notifications(id,recipient_id,audience,event_id,title,target) VALUES(%s,%s,%s,%s,%s,%s)',
                     (uuid4(), recipient, 'user', eid, title, Jsonb(target or {})))

    if kind == 'auction_created':
        conn.execute("""INSERT INTO marketplace.notifications(id,recipient_id,audience,event_id,title,target)
            SELECT gen_random_uuid(),user_id,'user',%s,%s,%s
            FROM marketplace.profiles WHERE role='customer'""",
            (eid, title, Jsonb(target or {})))
