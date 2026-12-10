@echo off
title Mise en ligne du jeu
cd /d C:\JEUX\Jeux
set "PATH=%PATH%;%LOCALAPPDATA%\Microsoft\WinGet\Links;%USERPROFILE%\.fly\bin"

rem --- L'outil Fly.io (une seule fois)
where flyctl >nul 2>nul
if errorlevel 1 (
  echo === Installation de l'outil Fly.io (une seule fois) ===
  winget install --id Fly-io.flyctl -e --accept-source-agreements --accept-package-agreements
)
where flyctl >nul 2>nul
if errorlevel 1 (
  echo L'outil Fly.io est installe. Ferme cette fenetre et relance Mettre-en-ligne.bat.
  pause
  exit /b 1
)

rem --- Connexion au compte (une page s'ouvre dans le navigateur, une seule fois)
flyctl auth whoami >nul 2>nul
if errorlevel 1 (
  echo.
  echo === Connexion a ton compte Fly.io : une page va s'ouvrir dans le navigateur ===
  flyctl auth login
)

rem --- Le site est cree une seule fois
flyctl status >nul 2>nul
if errorlevel 1 (
  echo.
  echo === Creation du site chantier-foret (une seule fois) ===
  flyctl apps create chantier-foret
  if errorlevel 1 (
    echo Le site n'a pas pu etre cree. As-tu bien ajoute ta carte sur fly.io ?
    echo Envoie une capture de cette fenetre a Claude.
    pause
    exit /b 1
  )
)

echo.
echo === Recuperation de la derniere version ===
git pull
call npm install
echo.
echo === Preparation du jeu (avec les modeles 3D et les sons) ===
call npm run build
if errorlevel 1 (
  echo Le jeu n'a pas pu etre prepare.
  pause
  exit /b 1
)

echo.
echo === Envoi vers le site (quelques minutes) ===
flyctl deploy --ha=false
if errorlevel 1 (
  echo La mise en ligne a echoue. Envoie une capture de cette fenetre a Claude.
  pause
  exit /b 1
)
echo.
echo ==================================================================
echo  C'est en ligne !  Adresse du jeu :  https://chantier-foret.fly.dev
echo  Clique sur "Creer une partie", puis donne le code a ton ami.
echo ==================================================================
pause
