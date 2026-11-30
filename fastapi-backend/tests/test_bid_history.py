import asyncio
from uuid import uuid4
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException
from app.auctions import history


@pytest.mark.parametrize('photo_outage', [False, True])
def test_history_returns_real_names_and_optional_photos(photo_outage):
    rows = [dict(id=uuid4(), amount='1500.00', created_at='2026-11-19',
                 own=own, name=name, photo_key=photo)
            for own, name, photo in [(True, 'Mary', 'users/mary/photo'),
                                     (False, 'John', None)]]

    class Result:
        def fetchone(self):
            return {'exists': True}

        def fetchall(self):
            return rows

    class Database:
        def execute(self, sql, params):
            if 'auction_bids' in sql:
                assert 'p.name' in sql and 'p.photo AS photo_key' in sql
                assert params[0] == 'mary'
                assert params[-2:] == (24, 0)
            return Result()

    resolver = AsyncMock(return_value={'users/mary/photo': 'https://example.com/mary.jpg'})
    if photo_outage:
        resolver.side_effect = HTTPException(503, 'Unavailable')
    with patch('app.auctions.media', resolver):
        result = asyncio.run(history(uuid4(), object(), 24, 0, {'user_id': 'mary'}, Database()))
    assert [bid['name'] for bid in result] == ['Mary', 'John']
    assert result[0]['own'] is True
    assert result[0]['avatar'] == ('' if photo_outage else 'https://example.com/mary.jpg')
    assert result[1]['avatar'] == ''
    assert all('photo_key' not in bid for bid in result)
    resolver.assert_awaited_once()
