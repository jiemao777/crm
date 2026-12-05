$ErrorActionPreference = 'Stop'
$pangooRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$pangooStatePath = Join-Path $pangooRoot '.scratch/pangoo-local-runtime/supervisor.json'
if (Test-Path -LiteralPath $pangooStatePath) {
    $pangooState = Get-Content -LiteralPath $pangooStatePath | ConvertFrom-Json
    $pangooExisting = Get-CimInstance Win32_Process -Filter "ProcessId=$($pangooState.pid)"
    if ($pangooExisting -and $pangooExisting.CommandLine -like '*pangoo-local.mjs*supervise*') {
        Write-Output 'Pangoo is already running: http://localhost:3300/pangoo'
        exit 0
    }
}
$pangooNode = 'C:/Users/Chen/AppData/Local/Volta/tools/image/node/24.21.0/node.exe'
$pangooProcess = Start-Process -FilePath $pangooNode -ArgumentList @('tools/local-runtime/pangoo-local.mjs', 'supervise') -WorkingDirectory $pangooRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $pangooRoot '.scratch/pangoo-local-runtime/supervisor-out.log') -RedirectStandardError (Join-Path $pangooRoot '.scratch/pangoo-local-runtime/supervisor-error.log') -PassThru
Write-Output "Started Pangoo supervisor $($pangooProcess.Id): http://localhost:3300/pangoo"
