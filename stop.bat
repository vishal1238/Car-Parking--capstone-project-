@echo off
echo Stopping PARKNOVA services...
taskkill /FI "WINDOWTITLE eq PARKNOVA_FASTAPI*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq PARKNOVA_MERN*" /T /F >nul 2>&1
echo PARKNOVA services stopped.
