@echo off
chcp 65001 >nul
REM Met « Barbouille ! » en ligne sur Fly.io : https://barbouille-jeu.fly.dev (le Canon reste en ligne à côté).
cd /d "C:\JEUX\JEUX canon\Jeux"
git fetch origin claude/project-thread-t2vpap
git checkout claude/project-thread-t2vpap
git pull
cd peinture
call fly apps create barbouille-jeu 2>nul
call fly deploy --ha=false
call fly scale count 1 --yes
echo.
echo C'est en ligne : https://barbouille-jeu.fly.dev
pause
