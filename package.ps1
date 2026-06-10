$ErrorActionPreference = 'Stop'

$Root = $PSScriptRoot
$Dist = Join-Path $Root 'dist'
$Version = (Get-Content (Join-Path $Root 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
$ZipPath = Join-Path $Dist "network-har-recorder-v$Version.zip"
$UnpackedDir = Join-Path $Dist "network-har-recorder-v$Version"

$Include = @(
  'manifest.json',
  'background.js',
  'zip.js',
  'har-utils.js',
  'popup.html',
  'popup.js',
  'viewer.html',
  'viewer.js',
  'open.html',
  'open.js',
  'info.html',
  'info.js',
  'options.html',
  'options.js',
  'guide.txt'
)

$IncludeDirs = @('icons')

$StaleRuLocale = Join-Path $Root '_locales\ru'
if (Test-Path -LiteralPath $StaleRuLocale) {
  Remove-Item -LiteralPath $StaleRuLocale -Recurse -Force
}

Get-ChildItem -LiteralPath $Dist -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force
New-Item -ItemType Directory -Force -Path $Dist | Out-Null

$Temp = Join-Path $env:TEMP ("network-har-recorder-pack-" + [Guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Force -Path $Temp | Out-Null

try {
  foreach ($file in $Include) {
    $source = Join-Path $Root $file
    if (-not (Test-Path -LiteralPath $source)) { throw "Missing file: $file" }
    Copy-Item -LiteralPath $source -Destination (Join-Path $Temp $file) -Force
  }
  foreach ($dir in $IncludeDirs) {
    $source = Join-Path $Root $dir
    if (-not (Test-Path -LiteralPath $source)) { throw "Missing directory: $dir" }
    Copy-Item -LiteralPath $source -Destination (Join-Path $Temp $dir) -Recurse -Force
  }

  Compress-Archive -Path (Join-Path $Temp '*') -DestinationPath $ZipPath -Force

  New-Item -ItemType Directory -Force -Path $UnpackedDir | Out-Null
  foreach ($file in $Include) {
    Copy-Item -LiteralPath (Join-Path $Temp $file) -Destination (Join-Path $UnpackedDir $file) -Force
  }
  foreach ($dir in $IncludeDirs) {
    Copy-Item -LiteralPath (Join-Path $Temp $dir) -Destination (Join-Path $UnpackedDir $dir) -Recurse -Force
  }

  Write-Host "OK: $ZipPath" -ForegroundColor Green
  Write-Host "OK: $UnpackedDir" -ForegroundColor Green
}
finally {
  Remove-Item -LiteralPath $Temp -Recurse -Force -ErrorAction SilentlyContinue
}
