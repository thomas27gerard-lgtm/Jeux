@echo off
chcp 65001 >nul
REM Lance « Démolition à 6 » sur ton PC : http://localhost:8790/demolition/
cd /d "%~dp0..\cascade"
if not exist node_modules call npm install
set PORT=8790
start http://localhost:8790/demolition/
node server/server.js
