@echo off
setlocal

set "PROJECT_ROOT=%~dp0.."
set "KLBS_EXE=%PROJECT_ROOT%\dist\win-unpacked\KAIRA LUXE BILLING SYSTEM.exe"
set "KLBS_QUALIFICATION_PROFILE=1"
set "KLBS_QUALIFICATION_USER_DATA_PATH=%PROJECT_ROOT%\dev-data\klbs-3.0.0\qualification-profile"

if not exist "%KLBS_EXE%" (
    echo Qualification build not found:
    echo "%KLBS_EXE%"
    echo Run npm run pack from the project folder first.
    exit /b 1
)

start "" "%KLBS_EXE%"
endlocal
