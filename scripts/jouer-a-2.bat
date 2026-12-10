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

echo.
echo === Lancement du serveur de partie ===
start "Serveur de partie (ne pas fermer)" cmd /k "cd /d C:\JEUX\Jeux && npm start --workspace server"
timeout /t 3 >nul
start "" http://localhost:8080

rem --- Adresse FIXE (ngrok) si elle a ete reglee une fois, sinon adresse temporaire (cloudflared)
set "ADRESSE="
if exist "C:\JEUX\adresse-fixe.txt" set /p ADRESSE=<"C:\JEUX\adresse-fixe.txt"
if defined ADRESSE goto ngrok

where cloudflared >nul 2>nul
if errorlevel 1 (
  echo.
  echo === Installation de l'outil de partage cloudflared (une seule fois) ===
  winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
  set "PATH=%PATH%;C:\Program Files (x86)\cloudflared;C:\Program Files\cloudflared"
)
echo.
echo ==================================================================
echo  Une adresse qui finit par .trycloudflare.com va s'afficher
echo  ci-dessous. Envoie-la a ton ami avec le CODE affiche en haut a
echo  droite de ton jeu. Pour arreter : ferme les fenetres noires.
echo ==================================================================
echo.
cloudflared tunnel --url http://localhost:8080
pause
exit /b 0

:ngrok
set "PATH=%PATH%;%LOCALAPPDATA%\Microsoft\WinGet\Links"
where ngrok >nul 2>nul
if errorlevel 1 (
  echo === Installation de ngrok (une seule fois) ===
  winget install --id Ngrok.Ngrok -e --accept-source-agreements --accept-package-agreements
)
where ngrok >nul 2>nul
if errorlevel 1 (
  echo ngrok n'a pas pu etre installe. Ferme cette fenetre et relance Jouer-a-2.bat.
  pause
  exit /b 1
)
rem La cle ngrok (une seule fois) : on la colle ici, elle reste sur ce PC
if exist "%LOCALAPPDATA%\ngrok\ngrok.yml" goto ngrok_pret
echo.
echo Sur ngrok.com, ouvre "Your Authtoken", copie ta cle,
echo puis colle-la ici avec un clic droit et appuie sur Entree :
set /p CLE=Ta cle : 
ngrok config add-authtoken %CLE%
:ngrok_pret
echo.
echo ==================================================================
echo  Ton ami va sur :  https://%ADRESSE%
echo  et tape le CODE affiche en haut a droite de ton jeu.
echo  (La premiere fois, il clique sur "Visit Site".)
echo  Pour arreter : ferme les fenetres noires.
echo ==================================================================
echo.
ngrok http --url=%ADRESSE% 8080
pause
