@echo off
rem Wrapper so you can run:  run-branch 6   (from cmd or PowerShell, no execution-policy trouble)
rem Extra options pass through, e.g.:  run-branch 6 -SkipInstall
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-branch.ps1" %*
