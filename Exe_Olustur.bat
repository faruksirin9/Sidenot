@echo off
chcp 65001 >nul
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurun.
  pause
  exit /b 1
)
if not exist node_modules ( call npm install || ( pause & exit /b 1 ) )
echo Windows kurulum dosyasi olusturuluyor...
call npm run dist
if errorlevel 1 ( pause & exit /b 1 )
explorer dist
pause
