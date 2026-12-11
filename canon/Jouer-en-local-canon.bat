@echo off
chcp 65001 >nul
REM Lance Le Canon sur ton PC (multijoueur sur ton réseau) : http://localhost:8787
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
start http://localhost:8787
call npm start
