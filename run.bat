@echo off
title CineVerse 3D
cd /d "%~dp0"

if not exist "server.js" goto notextracted

where node >nul 2>nul
if errorlevel 1 goto nonode

node -e "process.exit(Number(process.versions.node.split('.')[0])>=18?0:1)"
if errorlevel 1 goto oldnode

if not exist ".env" copy ".env.example" ".env" >nul

echo Starting CineVerse 3D...
node server.js --open
echo.
echo The server stopped. Read the message above.
pause
exit /b

:notextracted
echo Please EXTRACT the zip first (right click - Extract All), then run run.bat.
pause
exit /b

:nonode
echo Node.js is not installed. Opening the download page.
echo Install the LTS version, then double-click run.bat again.
start "" "https://nodejs.org/en/download"
pause
exit /b

:oldnode
echo Your Node.js is too old. Install version 18 or newer from https://nodejs.org
start "" "https://nodejs.org/en/download"
pause
exit /b
