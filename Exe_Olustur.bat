@echo off
chcp 65001 >nul
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurun.
  pause
  exit /b 1
)
rem paketleri her seferinde kontrol et (yeni eklenen paketler de kurulsun)
call npm install --no-audit --no-fund || ( pause & exit /b 1 )
echo Windows kurulum dosyasi olusturuluyor...
call npm run dist
if errorlevel 1 ( pause & exit /b 1 )
explorer dist
pause
