@echo off
cd /d "%~dp0"
if not exist "server\.env" (
    echo [ERROR] server\.env not found. Run setup.bat or copy server\.env.example to server\.env.
    pause
    exit /b 1
)

echo Starting PARKNOVA FastAPI (Port 8000)...
start "PARKNOVA_FASTAPI" cmd /k "cd /d "%~dp0Availability Prediction" && .\.venv\Scripts\uvicorn.exe app:app --host 0.0.0.0 --port 8000"

echo Starting PARKNOVA MERN Stack (Express 5000 + React 5173)...
start "PARKNOVA_MERN" cmd /k "cd /d "%~dp0" && npm run dev"

echo All services launched!
echo Frontend: http://localhost:5173
echo Backend:  http://localhost:5000
echo FastAPI:  http://localhost:8000/docs
