@echo off
cd /d "%~dp0"
node scripts/local-backup.mjs create
pause
