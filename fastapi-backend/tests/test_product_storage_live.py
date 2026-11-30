"""Opt-in end-to-end API/Neon/S3 check. Only generated test records are removed."""
import base64
import hashlib
import os
import subprocess
import time
from pathlib import Path
from uuid import uuid4

import httpx
import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.rows import dict_row
from app.config import Settings
from app.main import create_app


def test_real_product_api_and_storage():
    if os.environ.get('RUN_STORAGE_TESTS') != '1':
        pytest.skip('Set RUN_STORAGE_TESTS=1 for real storage/API integration')
    root=Path(__file__).resolve().parents[2]
    settings=Settings(legacy_api_url='http://127.0.0.1:3002')
    tokens=[]
    product_id=None
    key=None
    service=None
    conn=psycopg.connect(settings.connection_string(),row_factory=dict_row,autocommit=True)
    try:
        selected={
            'seller':conn.execute("SELECT p.user_id FROM marketplace.profiles p JOIN marketplace.seller_applications a ON a.user_id=p.user_id WHERE a.status='approved' LIMIT 1").fetchone(),
            'admin':conn.execute("SELECT user_id FROM marketplace.role_assignments WHERE role='admin' LIMIT 1").fetchone(),
            'customer':conn.execute("SELECT p.user_id FROM marketplace.profiles p WHERE NOT EXISTS(SELECT 1 FROM marketplace.seller_applications a WHERE a.user_id=p.user_id) AND NOT EXISTS(SELECT 1 FROM marketplace.role_assignments r WHERE r.user_id=p.user_id) LIMIT 1").fetchone(),
        }
        if not all(selected.values()):
            pytest.skip('Need existing approved seller, admin and customer')
        auth={}
        for role,user in selected.items():
            token=uuid4().hex+uuid4().hex
            digest=hashlib.sha256(token.encode()).hexdigest()
            conn.execute("INSERT INTO marketplace.sessions(token_hash,user_id,expires_at,otp_verified) VALUES(%s,%s,now()+interval '10 minutes',true)",(digest,user['user_id']))
            tokens.append(digest)
            auth[role]={'Authorization':f'Bearer {token}'}
        service=subprocess.Popen(['node',str(root/'server'/'index.mjs')],cwd=root,
            env={**os.environ,'PORT':'3002','HOST':'127.0.0.1'},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
        for _ in range(60):
            if service.poll() is not None:
                pytest.fail('Isolated media service could not start on port 3002')
            try:
                if httpx.get('http://127.0.0.1:3002/health',timeout=2,trust_env=False).is_success:
                    break
            except httpx.HTTPError:
                pass
            time.sleep(.25)
        with TestClient(create_app(settings)) as client:
            image='iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWMQa/ITa/JjgFAAGFYDmaf17CQAAAAASUVORK5CYII='
            bad=client.post('/uploads',headers=auth['seller'],json={'contentType':'image/png','base64':base64.b64encode(b'not an image').decode()})
            assert bad.status_code==422, bad.text
            upload=client.post('/uploads',headers=auth['seller'],json={'contentType':'image/png','base64':image})
            assert upload.status_code==201, upload.text
            key=upload.json()['key']
            payload={'name':'Temporary live API storage check '+uuid4().hex,'description':'Temporary integration product',
                'category':'Electronics','condition':'New','price':'10.25','stock':2,'deliveryFee':'0.50','location':'Freetown','images':[key]}
            created=client.post('/products',headers=auth['seller'],json=payload)
            assert created.status_code==201, created.text
            product_id=created.json()['id']
            customer=client.get(f'/products/{product_id}',headers=auth['customer'])
            assert customer.status_code==200, customer.text
            with httpx.Client(trust_env=False,timeout=30) as storage:
                photo=storage.get(customer.json()['image'])
                assert photo.status_code==200
                assert photo.content==base64.b64decode(image)
            catalog=client.get('/products',params={'q':payload['name']},headers=auth['customer']).json()
            assert catalog['total']==1 and catalog['items'][0]['id']==product_id
            admins=client.get('/admin/products',params={'q':payload['name']},headers=auth['admin']).json()
            assert admins['items'][0]['seller_email']
            assert client.post('/products',headers=auth['customer'],json=payload).status_code==403
            assert client.patch(f'/seller/products/{product_id}',headers=auth['customer'],json=payload).status_code==403
            assert client.patch(f'/admin/products/{product_id}',headers=auth['customer'],json={'status':'hidden'}).status_code==403
            assert client.patch(f'/seller/products/{product_id}',headers=auth['seller'],json={**payload,'price':'11.75','stock':4}).status_code==200
            # A fresh app/pool observes committed changes, not an in-memory cache.
            with TestClient(create_app(settings)) as refreshed:
                stored=refreshed.get(f'/products/{product_id}',headers=auth['customer']).json()
                assert stored['price']=='11.75' and stored['stock']==4
            assert client.patch(f'/admin/products/{product_id}',headers=auth['admin'],json={'status':'hidden'}).status_code==200
            assert client.get(f'/products/{product_id}',headers=auth['customer']).status_code==404
            assert client.patch(f'/admin/products/{product_id}',headers=auth['admin'],json={'status':'published'}).status_code==200
            assert client.get(f'/products/{product_id}',headers=auth['customer']).status_code==200
            assert client.post(f'/seller/products/{product_id}/archive',headers=auth['seller'],json={}).status_code==200
            assert client.get(f'/products/{product_id}',headers=auth['customer']).status_code==404
            assert conn.execute('SELECT status FROM marketplace.products WHERE id=%s',(product_id,)).fetchone()['status']=='archived'
    finally:
        if service:
            service.terminate()
            service.wait(timeout=10)
        if product_id:
            conn.execute('DELETE FROM marketplace.products WHERE id=%s',(product_id,))
        for digest in tokens:
            conn.execute('DELETE FROM marketplace.sessions WHERE token_hash=%s',(digest,))
        conn.close()
        if key:
            subprocess.run(['node',str(root/'server'/'remove-test-image.mjs'),key],cwd=root,check=True,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
