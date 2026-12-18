@echo off
setlocal
cd /d "%~dp0"
set "DEMO_URL=http://127.0.0.1:5174/?demo=enterprise"
if not exist "dist\fixture\index.html" (
  call npm.cmd run build:fixture -- --outDir dist/fixture
  if errorlevel 1 goto failed
)
echo %DEMO_URL%
node -e "fetch(process.env.DEMO_URL,{redirect:'error',signal:AbortSignal.timeout(3000)}).then(async r=>process.exit(r.ok && (await r.text())===require('node:fs').readFileSync('dist/fixture/index.html','utf8') ? 0 : 2)).catch(()=>process.exit(1))"
if errorlevel 2 goto occupied
if errorlevel 1 goto launch
if /i "%~1"=="--check" exit /b 0
start "" "%DEMO_URL%"
exit /b 0
:launch
if /i "%~1"=="--check" exit /b 1
call npm.cmd run preview:enterprise -- --open "/?demo=enterprise"
if errorlevel 1 goto failed
exit /b 0
:occupied
echo Port 5174 belongs to another build. Existing processes have been left untouched.
:failed
if /i not "%~1"=="--check" pause
exit /b 1
