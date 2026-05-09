@echo off
chcp 65001 >nul 2>&1
echo 正在创建桌面快捷方式...

:: 获取项目目录
set PROJECT_DIR=%~dp0
set PROJECT_DIR=%PROJECT_DIR:~0,-1%

:: 获取桌面路径
for /f "tokens=*" %%i in ('powershell -NoProfile -Command "[Environment]::GetFolderPath('Desktop')"') do set DESKTOP=%%i

:: 创建 VBS 脚本来生成快捷方式
set VBS_FILE=%TEMP%\create_shortcut.vbs
(
echo Set WshShell = CreateObject("WScript.Shell"^)
echo Set Shortcut = WshShell.CreateShortcut("%DESKTOP%\MCP Task Bridge.lnk"^)
echo Shortcut.TargetPath = "%PROJECT_DIR%\start.bat"
echo Shortcut.WorkingDirectory = "%PROJECT_DIR%"
echo Shortcut.WindowStyle = 1
echo Shortcut.Description = "MCP Task Bridge 桌面版 IDE"
echo If CreateObject("Scripting.FileSystemObject"^).FileExists("%PROJECT_DIR%\build\icon.ico"^) Then
echo     Shortcut.IconLocation = "%PROJECT_DIR%\build\icon.ico"
echo End If
echo Shortcut.Save
echo WScript.Echo "快捷方式已创建到桌面！"
) > "%VBS_FILE%"

cscript //nologo "%VBS_FILE%"
del "%VBS_FILE%" >nul 2>nul

echo.
echo [OK] 桌面快捷方式 "MCP Task Bridge" 已创建！
echo     双击桌面图标即可启动应用。
echo.
pause
