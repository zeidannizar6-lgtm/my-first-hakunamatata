@echo off
chcp 65001 >nul
title Storefront - running on your computer
cd /d "%~dp0"

REM Stop an older copy of the site that may still be running, so the new version starts
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -like 'bun*') { Stop-Process -Id $p.Id -Force } }" >nul 2>nul
timeout /t 1 /nobreak >nul

echo.
echo  ===============================================
echo   Storefront - starting on your computer
echo  ===============================================
echo.

REM 1. Install Bun (the program that runs the website) if it's missing
where bun >nul 2>nul
if errorlevel 1 (
  if exist "%USERPROFILE%\.bun\bin\bun.exe" (
    set "PATH=%USERPROFILE%\.bun\bin;%PATH%"
  ) else (
    echo  Installing Bun - this happens only the first time...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "irm bun.sh/install.ps1 | iex"
    set "PATH=%USERPROFILE%\.bun\bin;%PATH%"
  )
)

where bun >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Bun could not be installed. Check your internet connection and run this file again.
  pause
  exit /b 1
)

REM 2. Download the image library the first time
if not exist "node_modules\sharp" (
  echo  Preparing the project - first time only...
  call bun install
)

REM 3. Create the demo store the first time
if not exist "data\store.db" (
  echo  Creating the demo store with sample products - about one minute...
  call bun src/seed/demo.ts > demo-login.txt
)

REM 4. Load any new store folders (stores\<name>\store.json)
call bun src/seed/import-store.ts --all stores
REM Demo orders + a staff login so the control panel has something to show (only fills empty stores)
call bun src/seed/demo-activity.ts alhafiri
call bun src/seed/demo-activity.ts castello
call bun src/seed/demo-activity.ts amigo
call bun src/seed/demo-activity.ts andrawos
call bun src/seed/demo-activity.ts bchic
call bun src/seed/demo-activity.ts elissa
call bun src/seed/demo-activity.ts redrose
call bun src/seed/demo-activity.ts flormar

REM 5. Create your operator login the first time
if not exist "operator-login.txt" (
  call bun src/seed/operator.ts admin@local.test "operator-pass-123" >nul
  > operator-login.txt echo Operator panel:  http://admin.localhost:3000
  >> operator-login.txt echo Email:           admin@local.test
  >> operator-login.txt echo Password:        operator-pass-123
)

echo.
echo  -----------------------------------------------
echo   The website is running. Keep this window open.
echo.
echo   LOG IN (everyone): http://localhost:3000
echo     operator  -^> your panel with all the shops
echo     owner     -^> that shop's full panel
echo     staff     -^> that shop's simple panel
echo     al-hafiri -^> the Al Hafiri shop as a customer (password only online)
echo     castello  -^> the Castello shop as a customer (password only online)
echo     (each new shop has its own preview login in preview-logins.txt)
echo.
echo   Demo shop:       http://demo.localhost:3000
echo   Al Hafiri:       http://alhafiri.localhost:3000
echo   Castello:        http://castello.localhost:3000
echo   Amigo:           http://amigo.localhost:3000
echo   Andrawos:        http://andrawos.localhost:3000
echo   b-chic:          http://bchic.localhost:3000
echo   Elissa:          http://elissa.localhost:3000
echo   Red Rose:        http://redrose.localhost:3000
echo   Flormar:         http://flormar.localhost:3000
echo.
echo   Logins are saved in demo-login.txt, operator-login.txt
echo   and in each shop folder: stores\^<shop^>\
echo   (owner-login.txt and staff-login.txt)
echo.
echo   To stop the website, close this window.
echo  -----------------------------------------------
echo.
type demo-login.txt
echo.

start "" "http://localhost:3000"
set NODE_ENV=development
REM On this computer the shops open without the preview password (it is only used online)
set PREVIEW_LOCK=off
bun src/server.ts
pause
