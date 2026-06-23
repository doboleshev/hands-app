@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  Руки — локальный сервер + API
echo  Приложение:  http://localhost:8080
echo  Админка:     http://localhost:8080/admin.html
echo  Ключ админа: hands2026
echo  Остановка:   Ctrl+C
echo.
python server.py
pause
