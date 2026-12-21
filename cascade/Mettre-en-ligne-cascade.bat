@echo off
chcp 65001 >nul
REM Met « Totally Accurate Stunt Simulator » en ligne sur https://chantier-foret.fly.dev, à la place de Crash-Trou.
REM Contient aussi le mode « Gloire à Lindomitus » (Rocher à fossiles, la cathédrale) (lien direct : https://chantier-foret.fly.dev/?mode=fossile).
REM Pour remettre Crash-Trou : double-clic sur crash\Mettre-en-ligne-crash.bat.
set DOSSIER=C:\JEUX\Jeux-cascade
set BRANCHE=claude/project-thread-3w5uk6
if not exist "%DOSSIER%" git clone --branch %BRANCHE% https://github.com/thomas27gerard-lgtm/Jeux.git "%DOSSIER%"
cd /d "%DOSSIER%"
git fetch origin %BRANCHE%
git checkout %BRANCHE%
git pull
cd cascade
call node scripts\copier-assets.mjs
call flyctl deploy --ha=false
call flyctl scale count 1 --yes
echo.
echo C'est en ligne : https://chantier-foret.fly.dev
pause
