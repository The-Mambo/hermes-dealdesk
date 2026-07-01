[CmdletBinding()]
param(
  [string]$SshAlias = "hermes-host",
  [int]$HermesLocalPort = 18643,
  [int]$HermesRemotePort = 8643,
  [switch]$ReplaceExisting
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$hermesUrl = "http://127.0.0.1:$HermesLocalPort/v1"

function Test-HermesTunnel {
  try {
    $health = Invoke-RestMethod -Uri "$hermesUrl/health" -TimeoutSec 3
    return $health.status -eq "ok"
  } catch {
    return $false
  }
}

if (-not (Test-HermesTunnel)) {
  Write-Host "Starting SSH tunnel on local port $HermesLocalPort..."
  $forward = "127.0.0.1:${HermesLocalPort}:127.0.0.1:${HermesRemotePort}"
  Start-Process -FilePath "ssh.exe" `
    -ArgumentList @("-N", "-o", "ExitOnForwardFailure=yes", "-L", $forward, $SshAlias) `
    -WindowStyle Hidden | Out-Null

  $ready = $false
  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    Start-Sleep -Milliseconds 500
    if (Test-HermesTunnel) {
      $ready = $true
      break
    }
  }
  if (-not $ready) {
    throw "Hermes tunnel did not become healthy. Start the SSH tunnel interactively and run this script again."
  }
}

$hermesKey = (& ssh.exe -o BatchMode=yes -o ConnectTimeout=8 $SshAlias `
  "cat ~/.hermes/profiles/dealdesk/api-server-key").Trim()
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($hermesKey)) {
  throw "Could not retrieve the DealDesk Hermes API key over SSH."
}

$stripeKey = $env:STRIPE_SECRET_KEY
if ([string]::IsNullOrWhiteSpace($stripeKey)) {
  $secureStripeKey = Read-Host "Stripe test secret key" -AsSecureString
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureStripeKey)
  try {
    $stripeKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  }
}
if (-not $stripeKey.StartsWith("sk_test_")) {
  throw "DealDesk requires a Stripe test secret beginning with sk_test_."
}

$listeners = Get-NetTCPConnection -LocalPort 4317 -State Listen -ErrorAction SilentlyContinue
if ($listeners) {
  if (-not $ReplaceExisting) {
    throw "Port 4317 already has an API process. Re-run with -ReplaceExisting to replace it."
  }
  foreach ($listener in $listeners) {
    Stop-Process -Id $listener.OwningProcess -Force
  }
  Start-Sleep -Milliseconds 600
}

$env:STRIPE_SECRET_KEY = $stripeKey
$env:HERMES_API_URL = $hermesUrl
$env:HERMES_API_KEY = $hermesKey
$env:HERMES_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free"

$stripeKey = $null
$hermesKey = $null

Write-Host "Starting DealDesk with Stripe test mode and Hermes/Nemotron..."
Set-Location $projectRoot
& npm.cmd run api
