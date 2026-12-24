@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist node_modules (
  echo Устанавливаю зависимости...
  call npm install
  if errorlevel 1 (
    echo Ошибка установки зависимостей.
    pause
    exit /b 1
  )
)

echo Запускаю «Странник туманных озёр»...
start "" http://localhost:5173
call npm run dev
