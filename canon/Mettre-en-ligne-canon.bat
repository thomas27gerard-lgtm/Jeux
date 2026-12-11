@echo off
chcp 65001 >nul
REM Met « Le Canon » en ligne sur Fly.io (https://canon-foret-nuit.fly.dev)
REM Les modèles 3D sous licence sont copiés depuis ton PC (ils ne sont pas sur GitHub).
cd /d C:\JEUX\Jeux
git checkout claude/project-thread-bec8ia
git pull
cd canon
if not exist public\assets-licence mkdir public\assets-licence
set SRC=C:\JEUX\JEUX canon\Asset
for %%n in (VEG_Pine_B VEG_Log_B VEG_Stump VEG_DeadTree_B VEG_Bush_Dry RCK_Boulder_M) do (
  for /r "%SRC%" %%f in (%%n.glb) do if exist "%%f" copy /y "%%f" public\assets-licence\ >nul
)
call npm install
call fly apps create canon-foret-nuit 2>nul
call fly deploy --ha=false
call fly scale count 1 --yes
echo.
echo C'est en ligne : https://canon-foret-nuit.fly.dev
pause
