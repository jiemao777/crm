$ErrorActionPreference = 'Stop'
$pangooRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$pangooStatePath = Join-Path $pangooRoot '.scratch/pangoo-local-runtime/supervisor.json'
if (!(Test-Path -LiteralPath $pangooStatePath)) { Write-Output 'No Pangoo supervisor is recorded.'; exit 0 }
$pangooState = Get-Content -LiteralPath $pangooStatePath | ConvertFrom-Json
$pangooProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$($pangooState.pid)"
if (!$pangooProcess) { Write-Output 'Pangoo supervisor has already stopped.'; exit 0 }
if ($pangooProcess.CommandLine -notlike '*pangoo-local.mjs*supervise*') { throw 'Recorded PID no longer belongs to Pangoo.' }
$pangooStarted = ([datetime]$pangooState.startedAt).ToUniversalTime()
if ([Math]::Abs(($pangooProcess.CreationDate.ToUniversalTime() - $pangooStarted).TotalSeconds) -gt 15) { throw 'Supervisor creation time does not match.' }
& taskkill.exe /PID $pangooState.pid /T /F
if ($LASTEXITCODE -ne 0) { throw 'Pangoo process tree could not be stopped.' }
Write-Output 'Pangoo stopped.'
