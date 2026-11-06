@echo off
setlocal
if not exist "build\Release" mkdir "build\Release"
cl.exe /nologo /W4 /LD /I "%~dp0node-gyp-cache\22.23.2\include\node" /DNODE_GYP_MODULE_NAME=napi_probe handle-relative-probe.c /link /LIBPATH:"%~dp0node-gyp-cache\22.23.2\x64" node.lib /OUT:"build\Release\napi_probe_rootchain_acceptance.node"
if errorlevel 1 exit /b %errorlevel%
