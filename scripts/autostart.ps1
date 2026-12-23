# Starts PASA-BUY when you sign in to Windows, and again within a minute if it stops.
#   install  add the scheduled task for your account and start it
#   remove   stop PASA-BUY and delete the task
#   status   show whether the task and the server are running
#   run      used by the task itself: start the server unless the port is already in use
param(
  [Parameter(Mandatory)][ValidateSet('install', 'remove', 'status', 'run')][string]$Action,
  [string]$Entry = 'server/index.js',
  [int]$Port = 3000
)
$ErrorActionPreference = 'Stop'
$name = 'PASA-BUY server'
$root = Split-Path $PSScriptRoot
function Test-Server { [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) }

# Ending the task can leave Node running, so the server on the port is stopped as well.
function Stop-Server {
  foreach ($id in (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue).OwningProcess | Select-Object -Unique) {
    if ((Get-CimInstance Win32_Process -Filter "ProcessId=$id").CommandLine -like "*$Entry*") { Stop-Process -Id $id -Force }
  }
}

switch ($Action) {
  'run' {
    # Started by hand in another window: do not start a second one.
    if (Test-Server) { exit 0 }
    Set-Location $root
    $env:PORT = $Port
    & node --env-file-if-exists=.env $Entry
    exit $LASTEXITCODE
  }
  'install' {
    if (-not (Test-Path (Join-Path $root 'dist\index.html'))) { throw 'Run npm.cmd run build first.' }
    $arguments = '--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "{0}" run' -f $PSCommandPath
    $task = @{
      Action   = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument $arguments -WorkingDirectory $root
      # The task repeats every minute. While the server runs, Windows ignores the new start.
      Trigger  = @(
        (New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"),
        (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1))
      )
      Settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
    }
    Register-ScheduledTask -TaskName $name @task -Force | Out-Null
    Start-ScheduledTask -TaskName $name
    'PASA-BUY now starts by itself. To undo: powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1 remove'
  }
  'remove' {
    if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) {
      Stop-ScheduledTask -TaskName $name
      Unregister-ScheduledTask -TaskName $name -Confirm:$false
    }
    Stop-Server
    'The task is removed. PASA-BUY no longer starts by itself.'
  }
  'status' {
    $task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    'Task: ' + $(if ($task) { $task.State } else { 'not installed' })
    'Server on port ' + $Port + ': ' + $(if (Test-Server) { 'running' } else { 'stopped' })
  }
}
