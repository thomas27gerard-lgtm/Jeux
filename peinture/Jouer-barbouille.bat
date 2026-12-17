@echo off
chcp 65001 >nul
REM Lance « Barbouille ! » sur ton PC : http://localhost:8788
REM et l'ouvre aussi sur Internet pour ton pote : https://scarcity-oversized-primarily.ngrok-free.dev
cd /d "C:\JEUX\JEUX canon\Jeux"
git fetch origin claude/project-thread-t2vpap
git checkout claude/project-thread-t2vpap
git pull
cd peinture
call npm install
where ngrok >nul 2>nul && start "ngrok (lien pour ton pote)" ngrok http --url=scarcity-oversized-primarily.ngrok-free.dev 8788
start http://localhost:8788
echo.
echo Ton pote ouvre : https://scarcity-oversized-primarily.ngrok-free.dev
echo Toi : "Creer une partie", tu lui donnes le code a 4 lettres.
echo.
call npm start
