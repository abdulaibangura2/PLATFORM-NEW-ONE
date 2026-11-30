from fastapi.testclient import TestClient
from app.main import create_app
from app.config import Settings


def test_browser_can_preflight_auction_delete():
    settings = Settings()
    app = create_app(settings, pool=object())
    client = TestClient(app)
    origin = settings.origins()[0]
    response = client.options('/admin/auctions/00000000-0000-0000-0000-000000000001', headers={
        'Origin': origin,
        'Access-Control-Request-Method': 'DELETE',
        'Access-Control-Request-Headers': 'authorization,content-type',
    })
    assert response.status_code == 200
    assert response.headers['access-control-allow-origin'] == origin
    assert 'DELETE' in response.headers['access-control-allow-methods']


def test_unknown_origin_is_rejected():
    client = TestClient(create_app(Settings(), pool=object()))
    response = client.options('/admin/auctions/00000000-0000-0000-0000-000000000001', headers={
        'Origin': 'https://untrusted.invalid',
        'Access-Control-Request-Method': 'DELETE',
    })
    assert response.status_code == 400
    assert 'access-control-allow-origin' not in response.headers
