$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$desktop = [Environment]::GetFolderPath('Desktop')
$WshShell = New-Object -ComObject WScript.Shell
$lnkPath = Join-Path $desktop "MCP Task Bridge.lnk"
$shortcut = $WshShell.CreateShortcut($lnkPath)
$shortcut.TargetPath = Join-Path $projectDir "start.bat"
$shortcut.WorkingDirectory = $projectDir
$shortcut.WindowStyle = 1
$shortcut.Description = "MCP Task Bridge Desktop IDE"
$iconPath = Join-Path $projectDir "build\icon.ico"
if (Test-Path $iconPath) { $shortcut.IconLocation = $iconPath }
$shortcut.Save()
Write-Host "[OK] Desktop shortcut created: $lnkPath"
