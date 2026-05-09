@echo off
chcp 65001 >nul 2>&1
title MCP Task Bridge
cd /d "%~dp0"
call start.bat
