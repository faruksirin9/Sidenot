@echo off
chcp 65001 >nul
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurup tekrar deneyin.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Paketler kuruluyor, bu ilk seferde birkac dakika surebilir...
  call npm install
  if errorlevel 1 ( pause & exit /b 1 )
)
echo Sidenote baslatiliyor... (kapatmak icin tepsi simgesi ^> Cikis)
call npm start
