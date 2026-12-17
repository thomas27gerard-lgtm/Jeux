@echo off
chcp 65001 >nul
REM Met « Barbouille ! » en ligne sur https://chantier-foret.fly.dev, à la place du Canon.
REM Pour remettre le Canon : double-clic sur Mettre-en-ligne-canon.bat (branche du Canon).
cd /d "C:\JEUX\JEUX canon\Jeux"
git fetch origin claude/project-thread-t2vpap
git checkout claude/project-thread-t2vpap
git pull
cd peinture
call fly deploy --ha=false
call fly scale count 1 --yes
echo.
echo C'est en ligne : https://chantier-foret.fly.dev
pause
