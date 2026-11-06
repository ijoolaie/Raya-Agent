@echo off
setlocal
cd /d "%~dp0" || exit /b 10
where node >nul 2>nul || exit /b 11
node server.mjs
