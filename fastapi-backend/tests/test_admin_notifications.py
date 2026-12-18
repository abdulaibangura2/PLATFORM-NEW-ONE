"""Unread pagination and per-admin read state, verified without committed writes."""
import os
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from app.auth import admin, principal
from app.config import Settings
from app.db import connection
from app.main import create_app


def test_admin_unread_notifications_filter_before_pagination():
    if os.environ.get('RUN_NOTIFICATION_DB_TESTS') != '1':
        pytest.skip('Set RUN_NOTIFICATION_DB_TESTS=1 for rollback-only notification verification')
    try:
        conn = psycopg.connect(Settings().connection_string(), row_factory=dict_row)
    except psycopg.Error:
        raise RuntimeError('Database connection unavailable; credentials suppressed.') from None
    try:
        conn.execute("SET LOCAL statement_timeout='15s'")
        conn.execute("SET LOCAL lock_timeout='5s'")
        users = conn.execute('SELECT user_id FROM marketplace.profiles ORDER BY user_id LIMIT 2').fetchall()
        if len(users) < 2:
            pytest.skip('Need two existing profile IDs; no existing profile is modified')
        uid, other_uid = (row['user_id'] for row in users)
        event_id, read_id, unread_id = uuid4(), uuid4(), uuid4()
        conn.execute("INSERT INTO marketplace.activity_events(id,actor_id,kind,record_id) VALUES(%s,%s,'notification_test',%s)",
                     (event_id, uid, str(event_id)))
        conn.execute("""INSERT INTO marketplace.notifications(id,audience,event_id,title,created_at)
            VALUES(%s,'admin',%s,'Read verification message',now()+interval '2 days'),
                  (%s,'admin',%s,'Unread verification message',now()+interval '1 day')""",
                     (read_id,event_id,unread_id,event_id))
        conn.execute('INSERT INTO marketplace.notification_reads(notification_id,user_id) VALUES(%s,%s),(%s,%s)',
                     (read_id,uid,unread_id,other_uid))
        app = create_app(Settings(), pool=object())
        app.dependency_overrides[connection] = lambda: conn
        app.dependency_overrides[admin] = lambda: {'user_id':uid,'is_admin':True}
        app.dependency_overrides[principal] = lambda: {'user_id':uid,'is_admin':True}
        with TestClient(app) as client:
            result = client.get('/admin/notifications?unread_only=true&limit=1')
            assert result.status_code == 200
            assert result.json()[0]['id'] == str(unread_id)
            assert result.json()[0]['read_at'] is None
            # The existing history API remains available when unread_only is absent.
            assert client.get('/admin/notifications?limit=1').json()[0]['id'] == str(read_id)
            assert client.post(f'/me/notifications/{unread_id}/read').status_code == 200
            remaining = client.get('/admin/notifications?unread_only=true').json()
            assert not any(row['id'] in (str(read_id),str(unread_id)) for row in remaining)
        assert conn.execute('SELECT count(*) AS n FROM marketplace.notifications WHERE id IN (%s,%s)',
                            (read_id,unread_id)).fetchone()['n'] == 2
    finally:
        conn.rollback()
        conn.close()
