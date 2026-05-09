@echo off
chcp 65001 >nul 2>&1
title MCP Task Bridge - Desktop IDE
color 0A

echo ============================================
echo    MCP Task Bridge 桌面版 - 一键启动
echo ============================================
echo.

:: 进入项目目录
cd /d "%~dp0"

:: 检查 Node.js
where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
    color 0C
    echo [错误] 未检测到 Node.js！
    echo 请前往 https://nodejs.org/ 下载安装 Node.js LTS 版本
    echo.
    pause
    exit /b 1
)
for /f "tokens=*" %%i in ('node --version') do echo [OK] Node.js %%i

:: 检查 Python
set PYTHON_CMD=
where python >nul 2>&1 && set PYTHON_CMD=python
if "%PYTHON_CMD%"=="" where python3 >nul 2>&1 && set PYTHON_CMD=python3
if "%PYTHON_CMD%"=="" where py >nul 2>&1 && set PYTHON_CMD=py
if "%PYTHON_CMD%"=="" (
    color 0E
    echo [警告] 未检测到 Python，AI 后端将无法启动
    echo 请前往 https://www.python.org/ 下载 Python 3.10+
    echo.
) else (
    for /f "tokens=*" %%i in ('%PYTHON_CMD% --version 2^>^&1') do echo [OK] %%i
)

echo.

:: 安装根目录依赖
if not exist "node_modules\electron" (
    echo [1/4] 首次运行，安装 Electron 依赖（约2-5分钟）...
    set ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/
    call npm install --loglevel error
    if %ERRORLEVEL% neq 0 (
        color 0C
        echo [错误] npm install 失败！请检查网络连接。
        pause
        exit /b 1
    )
    echo [OK] Electron 依赖安装完成
) else (
    echo [1/4] Electron 依赖已就绪
)

:: 安装前端依赖
if not exist "frontend\node_modules\.vite" (
    if not exist "frontend\node_modules\react" (
        echo [2/4] 安装前端依赖...
        cd frontend && call npm install --loglevel error && cd ..
        echo [OK] 前端依赖安装完成
    ) else (
        echo [2/4] 前端依赖已就绪
    )
) else (
    echo [2/4] 前端依赖已就绪
)

:: Python 依赖
if not "%PYTHON_CMD%"=="" (
    if exist "requirements.txt" (
        echo [3/4] 检查 Python 依赖...
        %PYTHON_CMD% -m pip install -r requirements.txt -q 2>nul
        echo [OK] Python 依赖已就绪
    )
) else (
    echo [3/4] 跳过 Python 依赖（未安装 Python）
)

:: ── 彻底释放 8765 端口 ──
echo.
echo [清理] 释放端口 8765...
:kill_port
set FOUND_PORT=0
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8765" ^| findstr "LISTENING" 2^>nul') do (
    set FOUND_PORT=1
    echo [清理] 终止占用进程 PID: %%a
    taskkill /f /pid %%a >nul 2>nul
)
if %FOUND_PORT%==1 (
    timeout /t 2 /nobreak >nul
    goto kill_port
)
echo [OK] 端口 8765 已释放

:: ── 构建 ──
echo.
echo [4/4] 构建应用...

:: 构建前端
set ELECTRON_BUILD=1
cd frontend
call npx vite build --logLevel error 2>nul
cd ..

:: 编译 Electron（preload.cjs 是手写 CommonJS，tsc 不会覆盖）
call node ./node_modules/typescript/bin/tsc -p tsconfig.electron.json 2>nul
echo [OK] 构建完成
echo.

:: ── 启动 ──
echo ============================================
echo    启动 MCP Task Bridge 桌面版...
echo ============================================
echo.
echo * 应用窗口将自动弹出
echo * Python 后端将自动在后台启动
echo * 关闭此窗口 = 关闭应用
echo.

set NODE_ENV=development
node node_modules\electron\cli.js .

echo.
echo 应用已退出。
pause
