@echo off
chcp 65001 >nul
REM Met « Le Canon » en ligne sur Fly.io (https://chantier-foret.fly.dev), à la place du jeu de chantier.
REM Pour remettre le jeu de chantier : demande à Claude (sauvegarde : C:\JEUX\fly-chantier-sauvegarde.toml).
REM Les modèles 3D sous licence sont copiés depuis ton PC (ils ne sont pas sur GitHub).
cd /d "C:\JEUX\JEUX canon\Jeux"
git checkout claude/project-thread-bec8ia
git pull
cd canon
if not exist public\assets-licence mkdir public\assets-licence
set SRC=C:\JEUX\JEUX canon\Asset
for %%n in (VEG_Pine_B VEG_Log_B VEG_Stump VEG_DeadTree_B VEG_Bush_Dry RCK_Boulder_M) do (
  for /r "%SRC%" %%f in (%%n.glb) do if exist "%%f" copy /y "%%f" public\assets-licence\ >nul
)
call npm install
call fly deploy --ha=false
call fly scale count 1 --yes
echo.
echo C'est en ligne : https://chantier-foret.fly.dev
pause
