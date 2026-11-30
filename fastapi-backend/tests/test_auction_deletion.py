from datetime import datetime, timedelta, timezone
from uuid import uuid4
import pytest
from fastapi import HTTPException
from app import auctions


class Connection:
    def __init__(self): self.calls=[]
    def execute(self, sql, params=None):
        self.calls.append(sql)
        return self
    def fetchone(self): return {'now': datetime.now(timezone.utc)}


@pytest.mark.parametrize('status,days', [('published',1),('hidden',1),('cancelled',-1)])
def test_rejects_unfinished_and_cancelled(monkeypatch,status,days):
    monkeypatch.setattr(auctions,'get_locked',lambda *_: {'status':status,'ends_at':datetime.now(timezone.utc)+timedelta(days=days)})
    conn=Connection()
    with pytest.raises(HTTPException) as error:
        auctions.delete_ended(uuid4(),{'user_id':'admin'},conn)
    assert error.value.status_code==409
    assert not any('UPDATE' in sql for sql in conn.calls)


def test_delete_preserves_records_and_retry_is_safe(monkeypatch):
    row={'status':'closed','ends_at':datetime.now(timezone.utc)-timedelta(days=1)}
    monkeypatch.setattr(auctions,'get_locked',lambda *_: row)
    events=[]
    monkeypatch.setattr(auctions,'event',lambda *args,**kwargs: events.append(args))
    conn=Connection()
    assert auctions.delete_ended(uuid4(),{'user_id':'admin'},conn)=={'ok':True}
    assert sum('SET deleted_at' in sql for sql in conn.calls)==1
    assert not any('DELETE FROM' in sql for sql in conn.calls)
    row['deleted_at']=datetime.now(timezone.utc)
    auctions.delete_ended(uuid4(),{'user_id':'admin'},conn)
    assert len(events)==1


def test_due_auction_is_closed_before_deletion(monkeypatch):
    row={'status':'published','ends_at':datetime.now(timezone.utc)-timedelta(seconds=1)}
    monkeypatch.setattr(auctions,'get_locked',lambda *_:row)
    closed=[]
    monkeypatch.setattr(auctions,'close_one',lambda *args:closed.append(True) or row)
    monkeypatch.setattr(auctions,'event',lambda *args,**kwargs:None)
    auctions.delete_ended(uuid4(),{'user_id':'admin'},Connection())
    assert closed==[True]
