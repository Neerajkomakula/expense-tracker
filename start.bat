@echo off
echo ============================================
echo   Expense Tracker - Startup
echo ============================================

echo.
echo [1/3] Starting MongoDB service...
net start MongoDB 2>nul
if %errorlevel% neq 0 (
  echo MongoDB may already be running or needs admin rights.
  echo If the app fails to connect, run this file as Administrator.
)

echo.
echo [2/3] Installing dependencies (first time only)...
cd /d "%~dp0backend"
call npm install --silent

echo.
echo [3/3] Starting server...
echo.
echo  Open your browser at: http://localhost:3000
echo.
node server.js
