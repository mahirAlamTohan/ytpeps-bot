# Once-a-minute tick for Windows Task Scheduler.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\cron.ps1
#
# Same contract as scripts/cron.sh: read .env, POST 127.0.0.1:${PORT}/api/cron
# with x-sync-secret, append "[timestamp] cron <code> <body>" to logs\cron.log,
# exit non-zero unless the status is 200. The app decides which job is due.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'

if (Test-Path -LiteralPath $envFile) {
  Get-Content -LiteralPath $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith('#') -and $line -match '^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
      $name = $Matches[1]
      $value = $Matches[2].Trim()
      if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
        $value = $value.Substring(1, $value.Length - 2)
      }
      [Environment]::SetEnvironmentVariable($name, $value, 'Process')
    }
  }
}

if (-not $env:SYNC_SECRET) {
  Write-Output "[$(Get-Date -Format o)] cron 0 SYNC_SECRET is not set (looked in $envFile)"
  exit 1
}

$port = if ($env:PORT) { $env:PORT } else { '3000' }
$uri = "http://127.0.0.1:$port/api/cron"
$logDir = Join-Path $root 'logs'
if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir | Out-Null }
$logPath = Join-Path $logDir 'cron.log'

$code = 0
$body = ''
try {
  $resp = Invoke-WebRequest -Uri $uri -Method Post -Headers @{ 'x-sync-secret' = $env:SYNC_SECRET } -TimeoutSec 300 -UseBasicParsing
  $code = [int]$resp.StatusCode
  $body = $resp.Content
} catch {
  $response = $_.Exception.Response
  if ($response) { $code = [int]$response.StatusCode }
  if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $body = $_.ErrorDetails.Message } else { $body = $_.Exception.Message }
}

$oneLine = ($body -replace '\s+', ' ').Trim()
$entry = '[{0}] cron {1} {2}' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'), $code, $oneLine
Add-Content -LiteralPath $logPath -Value $entry -Encoding UTF8
Write-Output $entry

if ($code -ne 200) { exit 1 }
