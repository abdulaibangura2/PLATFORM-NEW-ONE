import httpx
from dotenv import dotenv_values
from pathlib import Path
checks=[]
with httpx.Client(timeout=45,trust_env=False) as client:
 for path,expected in [('/health',200),('/me',401),('/admin/overview',401),('/seller/products',401)]:
  response=client.get('http://127.0.0.1:8000'+path)
  checks.append((path,response.status_code))
  assert response.status_code==expected,(path,response.status_code)
 response=client.post('http://127.0.0.1:8000/auth/login',json={'email':'integration-check@example.invalid','password':'not-a-real-password','role':'customer'})
 checks.append(('existing auth upstream rejects invalid login',response.status_code))
 assert response.status_code==401
 values=dotenv_values(Path(__file__).resolve().parents[1]/'server'/'.env')
 response=client.get(values['NEON_AUTH_URL'].rstrip('/')+'/.well-known/jwks.json')
 assert response.status_code==200 and response.json().get('keys')
 checks.append(('Neon Auth JWKS reachable',200))
print(checks)
