@echo off
cd /d "%~dp0"
set "KARAKEEP_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if exist "%KARAKEEP_NODE%" (
  "%KARAKEEP_NODE%" scripts\local-service.mjs status
) else (
  node scripts\local-service.mjs status
)
pause
