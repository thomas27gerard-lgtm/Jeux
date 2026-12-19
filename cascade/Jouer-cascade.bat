@echo off
chcp 65001 >nul
REM Lance « Totally Accurate Stunt Simulator » sur ton PC : http://localhost:8789
REM et l'ouvre aussi sur Internet pour tes potes : https://scarcity-oversized-primarily.ngrok-free.dev
REM (ne lance pas Crash-Trou en même temps : ils utilisent le même port)
set DOSSIER=C:\JEUX\Jeux-cascade
set BRANCHE=claude/project-thread-cqosun
if not exist "%DOSSIER%" git clone --branch %BRANCHE% https://github.com/thomas27gerard-lgtm/Jeux.git "%DOSSIER%"
cd /d "%DOSSIER%"
git fetch origin %BRANCHE%
git checkout %BRANCHE%
git pull
cd cascade
call npm install
where ngrok >nul 2>nul && start "ngrok (lien pour tes potes)" ngrok http --url=scarcity-oversized-primarily.ngrok-free.dev 8789
start http://localhost:8789
echo.
echo Tes potes ouvrent : https://scarcity-oversized-primarily.ngrok-free.dev
echo Toi : "Creer une partie", tu leur donnes le code a 4 lettres.
echo.
call npm start
