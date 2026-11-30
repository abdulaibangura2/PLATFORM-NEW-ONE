import json
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from app.auth import principal
from app.config import Settings
from app.db import connection
from app.main import create_app


@pytest.mark.parametrize('storage_status', [200, 503, 403])
def test_seller_photos_preserve_records_and_permissions(storage_status):
    rows = [dict(id=str(uuid4()), user_id=f'seller-{i}', name=f'Seller {i}',
                 photo_key=f'users/seller-{i}/{uuid4()}' if i < 2 else '') for i in range(3)]
    calls = []

    class Result:
        def fetchall(self):
            return rows

        def fetchone(self):
            return rows[0]

    class Database:
        def execute(self, sql, params):
            assert 'p.photo AS photo_key' in sql
            return Result()

    def upstream(request):
        assert request.url.path == '/media/resolve'
        assert request.headers['authorization'] == 'Bearer test-admin'
        keys = json.loads(request.content)['keys']
        calls.append(keys)
        return httpx.Response(storage_status, json={key: f'https://storage.example/{key}' for key in keys}
                              if storage_status == 200 else {'error': 'Unavailable'})

    app = create_app(Settings(database_url='postgresql://test:test@localhost/test'),
                     pool=object(), transport=httpx.MockTransport(upstream))
    app.dependency_overrides[connection] = lambda: Database()
    app.dependency_overrides[principal] = lambda: {'is_admin': True}
    with TestClient(app) as client:
        headers = {'Authorization': 'Bearer test-admin'}
        response = client.get('/admin/seller-applications', headers=headers)
        assert response.status_code == 200
        result = response.json()
        assert len(result) == 3
        assert calls[0] == [row['photo_key'] for row in rows[:2]]
        for original, returned in zip(rows, result):
            assert returned['user_id'] == original['user_id']
            assert 'photo_key' not in returned
            assert returned['photo'] == (f"https://storage.example/{original['photo_key']}"
                                         if storage_status == 200 and original['photo_key'] else '')
        detail = client.get(f"/admin/seller-applications/{rows[0]['id']}", headers=headers)
        assert detail.status_code == 200
        assert detail.json() == result[0]
        app.dependency_overrides[principal] = lambda: {'is_admin': False}
        assert client.get('/admin/seller-applications', headers=headers).status_code == 403
        assert client.get(f"/admin/seller-applications/{rows[0]['id']}", headers=headers).status_code == 403
