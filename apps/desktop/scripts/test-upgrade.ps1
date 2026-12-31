# Installs the last release under the old name, then the installer in dist/ over it, and checks that
# one app is left, under the new name, with the old data. For CI's throwaway Windows machine only:
# it installs, replaces and removes the real app and its data.
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'Run this on CI only: it replaces the installed app and its data.' }

$old = '0.1.0-beta.4'
$guid = '67a0da3d-a18c-51e0-9aeb-8a5216d44af6'
$uninstall = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
$oldData = Join-Path $env:APPDATA 'Twitch Drop Collector'
$newData = Join-Path $env:APPDATA 'stream-drop-collector'
$programs = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$desktop = [Environment]::GetFolderPath('Desktop')
$env:TDC_E2E_INVISIBLE = '1'

function Check([string]$what, [bool]$ok) {
  if (-not $ok) { throw "FAIL $what" }
  Write-Host "ok  $what"
}
function Wait-For([string]$what, [scriptblock]$test, [int]$seconds = 90) {
  $end = (Get-Date).AddSeconds($seconds)
  while (-not (& $test)) {
    if ((Get-Date) -gt $end) { throw "FAIL $what (waited $seconds s)" }
    Start-Sleep -Milliseconds 500
  }
  Write-Host "ok  $what"
}
function Install([string]$file) {
  $done = Start-Process $file -ArgumentList '/S' -PassThru
  if (-not $done.WaitForExit(180000)) { throw "FAIL $file never finished" }
  if ($done.ExitCode -ne 0) { throw "FAIL $file ended with $($done.ExitCode)" }
}
function Entries { @(Get-ItemProperty "$uninstall\*" | Where-Object DisplayName -match 'Drop Collector') }
function Shortcuts([string]$folder) {
  @(Get-ChildItem $folder -Recurse -Filter '*Drop Collector*.lnk' | ForEach-Object BaseName)
}

$setup = Get-ChildItem (Join-Path $PSScriptRoot '..\dist\*-setup.exe') | Select-Object -First 1
if (-not $setup) { throw 'No installer in dist/' }

# The old release, with some settings, left running.
$oldSetup = Join-Path $env:RUNNER_TEMP 'old-setup.exe'
Invoke-WebRequest "https://github.com/kyleshrader/twitch-drop-collector/releases/download/v$old/twitch-drop-collector-$old-setup.exe" -OutFile $oldSetup
Install $oldSetup
Check 'the old release is installed' ((Entries).DisplayName -eq "Twitch Drop Collector $old" -or (Entries).DisplayName -eq 'Twitch Drop Collector')
$oldExe = Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Filter 'twitch-drop-collector.exe' | Select-Object -First 1
New-Item -ItemType Directory -Force $oldData | Out-Null
'{"version":2,"settings":{"general":{},"lists":{"groups":[{"id":"priority","name":"Kept","games":["Rust"]}]}}}' |
  Set-Content (Join-Path $oldData 'settings.json')
Start-Process $oldExe.FullName | Out-Null
Wait-For 'the old app made its database' { Test-Path (Join-Path $oldData 'tdc.db') }
Start-Sleep 5

Install $setup.FullName
Check 'the old app was closed' (-not (Get-Process 'twitch-drop-collector' -ErrorAction SilentlyContinue))
$entries = Entries
Check 'Installed apps has one entry' ($entries.Count -eq 1 -and $entries[0].PSChildName -eq $guid)
Check "it's under the new name" ($entries[0].DisplayName -like 'Stream Drop Collector*')
Check 'the Start menu has one shortcut' ((Shortcuts $programs) -join ',' -eq 'Stream Drop Collector')
Check 'the desktop has one shortcut' ((Shortcuts $desktop) -join ',' -eq 'Stream Drop Collector')
$exe = Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Filter 'stream-drop-collector.exe' | Select-Object -First 1
Check 'the new program is there' ($null -ne $exe)
Check 'the old program is gone' (-not (Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Filter 'twitch-drop-collector.exe'))

$before = (Get-FileHash (Join-Path $oldData 'settings.json')).Hash
if (-not (Get-Process 'stream-drop-collector' -ErrorAction SilentlyContinue)) { Start-Process $exe.FullName | Out-Null }
$log = Join-Path $newData 'logs\main.log'
Wait-For 'the new app starts' { (Test-Path $log) -and (Select-String 'Main window ready' $log -Quiet) }
$saved = Get-Content (Join-Path $newData 'settings.json') -Raw | ConvertFrom-Json
Check 'the data came over' ($saved.settings.internal.dataMigration -eq 1 -and $saved.settings.lists.groups.name -contains 'Kept')
Check 'the history database came over' (Test-Path (Join-Path $newData 'tdc.db'))
Check 'the old folder is unchanged' ((Get-FileHash (Join-Path $oldData 'settings.json')).Hash -eq $before)

Get-Process 'stream-drop-collector' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2
$remove = Get-ChildItem $exe.DirectoryName -Filter 'Uninstall*.exe' | Select-Object -First 1
Start-Process $remove.FullName -ArgumentList '/S' | Out-Null
Wait-For 'it uninstalls' { (Entries).Count -eq 0 -and -not (Test-Path $exe.FullName) }
Check 'uninstalling keeps the data' (Test-Path (Join-Path $newData 'tdc.db'))
