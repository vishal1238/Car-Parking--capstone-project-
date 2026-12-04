@echo off
cd /d "%~dp0"
echo === PARKNOVA Setup ===
echo Installing Node.js dependencies...
call npm install
call npm install --prefix server
call npm install --prefix client

echo Creating Python 3.12 virtual environment...
py -3.12 -m venv "Availability Prediction\.venv"
if errorlevel 1 (
    echo Python 3.12 not found via py launcher. Falling back to python...
    python -m venv "Availability Prediction\.venv"
)

echo Installing Python dependencies...
"Availability Prediction\.venv\Scripts\pip.exe" install -r "Availability Prediction\requirements.txt"

if not exist "server\.env" (
    copy "server\.env.example" "server\.env"
    echo Created server\.env from .env.example. Please update secrets before starting.
)

echo Setup complete! Run start.bat to launch PARKNOVA.
pause
