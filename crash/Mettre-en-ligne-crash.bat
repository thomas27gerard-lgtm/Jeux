@echo off
chcp 65001 >nul
REM Met « Crash-Trou » en ligne sur https://chantier-foret.fly.dev, à la place de Barbouille.
REM Pour remettre Barbouille : double-clic sur Mettre-en-ligne-barbouille.bat (dans le dossier de Barbouille).
set DOSSIER=C:\JEUX\Jeux-crash
set BRANCHE=claude/project-thread-963a6z
if not exist "%DOSSIER%" git clone --branch %BRANCHE% https://github.com/thomas27gerard-lgtm/Jeux.git "%DOSSIER%"
cd /d "%DOSSIER%"
git fetch origin %BRANCHE%
git checkout %BRANCHE%
git pull
cd crash
call node scripts\copier-assets.mjs
call flyctl deploy --ha=false
call flyctl scale count 1 --yes
echo.
echo C'est en ligne : https://chantier-foret.fly.dev
pause
