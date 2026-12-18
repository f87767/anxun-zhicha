@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\vite\bin\vite.js" (
    echo Missing frontend dependencies. Run npm.cmd ci in this folder.
    pause
    exit /b 1
)
echo Frontend only. The local R6-02 service runs separately on 127.0.0.1:18112.
echo http://127.0.0.1:5175/?demo=enterprise^&source=local#inventory
echo http://127.0.0.1:5175/?demo=enterprise^&source=local#analysis/external
call npm.cmd run dev:r602
if errorlevel 1 pause
