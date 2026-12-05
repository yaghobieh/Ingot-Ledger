@echo off
rem Ingot Ledger: a dev build for Windows, unsigned (IDEA-1451). Double-click it, or run it in a Command Prompt.
rem
rem What it makes: Ingot-Ledger-<version>-win-x64.exe (an NSIS installer) in apps\desktop\release\.
rem What it is not: signed. Windows SmartScreen will warn the first time ("More info", then "Run anyway").
rem Nothing is published, uploaded or released; the release is a separate step done by someone else.
rem
rem It touches only this folder (node_modules, apps\desktop\dist, apps\desktop\release) and, if pnpm is missing, enables it with corepack.
rem Any code-signing variables in your shell are ignored on purpose, so this script can never sign with, or leak, a real certificate.
rem
rem LEDGER_BUILD_DRY_RUN=1 prints the steps and runs nothing.
setlocal EnableExtensions
set "ROOT=%~dp0.."
set "DRY=%LEDGER_BUILD_DRY_RUN%"
if not defined DRY set "DRY=0"

cd /d "%ROOT%" || goto :stop_root
if not exist "pnpm-workspace.yaml" goto :stop_root
if not exist "apps\desktop" goto :stop_root

echo.
echo ==^> Checking Node
where node >nul 2>nul
if errorlevel 1 (
    if "%DRY%"=="1" (echo node not found ^(dry run continues^)) else (set "WHY=Node 20 or newer is needed ^(https://nodejs.org^)." & goto :stop)
) else (
    for /f "usebackq" %%v in (`node -p "process.versions.node.split('.')[0]"`) do set "NODE_MAJOR=%%v"
    if not defined NODE_MAJOR set "NODE_MAJOR=0"
    if %NODE_MAJOR% LSS 20 if not "%DRY%"=="1" (set "WHY=Node %NODE_MAJOR% found, 20 or newer is needed." & goto :stop)
)

echo.
echo ==^> Checking pnpm
where pnpm >nul 2>nul
if errorlevel 1 (
    call :run corepack enable || goto :failed
    call :run corepack prepare pnpm@10.28.0 --activate || goto :failed
)

echo.
echo ==^> Unsigned on purpose: ignoring signing variables
set "CSC_LINK="
set "CSC_KEY_PASSWORD="
set "CSC_NAME="
set "CSC_IDENTITY_AUTO_DISCOVERY="
set "WIN_CSC_LINK="
set "WIN_CSC_KEY_PASSWORD="
set "APPLE_API_KEY="
set "APPLE_API_KEY_ID="
set "APPLE_API_ISSUER="
set "APPLE_ID="
set "APPLE_APP_SPECIFIC_PASSWORD="
set "APPLE_TEAM_ID="

echo.
echo ==^> Installing packages ^(locked to pnpm-lock.yaml^)
call :run pnpm install --frozen-lockfile || goto :failed

echo.
echo ==^> Building the app
call :run pnpm --filter @ingot-ledger/desktop build || goto :failed

echo.
echo ==^> Packing the x64 installer ^(nsis^), nothing is published
call :run pnpm --filter @ingot-ledger/desktop exec electron-builder --win nsis --x64 --publish never || goto :failed

echo.
echo ==^> Done
echo Files are in %CD%\apps\desktop\release
if not "%DRY%"=="1" start "" "%CD%\apps\desktop\release"
exit /b 0

:run
echo + %*
if "%DRY%"=="1" exit /b 0
call %*
exit /b %ERRORLEVEL%

:stop_root
set "WHY=run it from a checkout of ingot-ledger ^(pnpm-workspace.yaml not found next to scripts\^)."
:stop
echo.
echo Ingot Ledger build stopped: %WHY%
if not "%DRY%"=="1" pause
exit /b 1

:failed
echo.
echo Ingot Ledger build failed. Read the lines above.
if not "%DRY%"=="1" pause
exit /b 1
