"""Run the shared API and existing authentication/media service together on Windows."""
import os
import socket
import subprocess
from pathlib import Path
import uvicorn

if __name__ == '__main__':
    root = Path(__file__).resolve().parent.parent
    for port in (3001, int(os.environ.get('API_PORT', '8000'))):
        with socket.socket() as probe:
            if probe.connect_ex(('127.0.0.1', port)) == 0:
                raise SystemExit(f'Port {port} is already in use. Stop the previous service before starting this launcher.')
    env = {**os.environ, 'PORT': '3001', 'HOST': '127.0.0.1'}
    flags = subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0
    child = subprocess.Popen(['node', str(root / 'server' / 'index.mjs')], cwd=root, env=env, creationflags=flags)
    try:
        uvicorn.run('app.main:app', host='0.0.0.0', port=int(os.environ.get('API_PORT', '8000')), access_log=False)
    finally:
        child.terminate()
        child.wait(timeout=10)
