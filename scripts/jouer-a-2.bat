@echo off
title Jeu - partie a 2 (ferme cette fenetre pour arreter la partie)
cd /d C:\JEUX\Jeux

echo === Recuperation de la derniere version ===
git pull
call npm install
echo.
echo === Preparation du jeu ===
call npm run build
if errorlevel 1 (
  echo Le jeu n'a pas pu etre prepare.
  pause
  exit /b 1
)

rem Le "tunnel" donne une adresse internet temporaire vers le jeu de ce PC (gratuit, sans compte)
where cloudflared >nul 2>nul
if errorlevel 1 (
  echo.
  echo === Installation de l'outil de partage cloudflared (une seule fois) ===
  winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
  set "PATH=%PATH%;C:\Program Files (x86)\cloudflared;C:\Program Files\cloudflared"
)

echo.
echo === Lancement du serveur de partie ===
start "Serveur de partie (ne pas fermer)" cmd /k "cd /d C:\JEUX\Jeux && npm start --workspace server"
timeout /t 3 >nul
start "" http://localhost:8080

echo.
echo ==================================================================
echo  Dans quelques secondes, une adresse qui finit par
echo  .trycloudflare.com va s'afficher ci-dessous (dans un cadre).
echo  Copie-la et envoie-la a ton ami : il l'ouvre dans son navigateur.
echo  Pour arreter la partie : ferme cette fenetre et celle du serveur.
echo ==================================================================
echo.
cloudflared tunnel --url http://localhost:8080
pause
