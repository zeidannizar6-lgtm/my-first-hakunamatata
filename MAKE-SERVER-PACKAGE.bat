@echo off
chcp 65001 >nul
title Make the server package
cd /d "%~dp0"
echo.
echo  ===============================================
echo   Making the package to put the shops online
echo  ===============================================
echo.
echo  It leaves out everything private: the passwords folder, logins,
echo  this computer's database and test orders, and photos you uploaded here.
echo.
set "OUT=%~dp0..\server-package.tgz"
tar -czf "%OUT%" --exclude=passwords --exclude=data --exclude=uploads --exclude=node_modules --exclude=.git --exclude=owner-login.txt --exclude=staff-login.txt --exclude=demo-login.txt --exclude=operator-login.txt --exclude=preview-logins.txt --exclude=.env -C "%~dp0." .
if errorlevel 1 (
  echo  Something went wrong making the package.
  pause
  exit /b 1
)
echo  Done: server-package.tgz is on your Desktop, next to this folder.
echo.
echo  To put it online (see docs\GO-LIVE.md for the full steps):
echo.
echo    1. Send it to the server. In PowerShell on the Desktop:
echo         scp server-package.tgz root@YOUR_SERVER_IP:/root/
echo.
echo    2. Log in to the server:   ssh root@YOUR_SERVER_IP
echo.
echo    3. First time:   mkdir -p /opt/storefront ^&^& tar -xzf /root/server-package.tgz -C /opt/storefront
echo                     bash /opt/storefront/deploy/install.sh
echo.
echo       Updating later:   bash /opt/storefront/deploy/update.sh /root/server-package.tgz
echo.
pause
