@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  python -m venv .venv
  if errorlevel 1 exit /b 1
)
.venv\Scripts\python.exe -m pip install -r requirements.lock.txt
if errorlevel 1 exit /b 1
rem The existing auth/media service is supervised by the Python launcher.
.venv\Scripts\python.exe run.py
