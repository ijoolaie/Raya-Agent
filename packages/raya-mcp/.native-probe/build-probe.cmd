@echo off
setlocal
set GYP_MSVS_VERSION=2022
where node-gyp >nul 2>nul || exit /b 11
node-gyp configure build --directory="%~dp0" --devdir="%~dp0node-gyp-cache"
exit /b %errorlevel%
