$ErrorActionPreference = 'Stop'

$Root = $PSScriptRoot
$Dist = Join-Path $Root 'dist'
$Version = (Get-Content (Join-Path $Root 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
$ZipPath = Join-Path $Dist "network-har-recorder-ws-v$Version.zip"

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
  'guide.txt',
  'README.md'
)

Get-ChildItem -LiteralPath $Dist -Directory -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force
New-Item -ItemType Directory -Force -Path $Dist | Out-Null
if (Test-Path -LiteralPath $ZipPath) { Remove-Item -LiteralPath $ZipPath -Force }

$Temp = Join-Path $env:TEMP ("network-har-recorder-ws-pack-" + [Guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Force -Path $Temp | Out-Null

try {
  foreach ($file in $Include) {
    $source = Join-Path $Root $file
    if (-not (Test-Path -LiteralPath $source)) { throw "Missing file: $file" }
    Copy-Item -LiteralPath $source -Destination (Join-Path $Temp $file) -Force
  }
  Compress-Archive -Path (Join-Path $Temp '*') -DestinationPath $ZipPath -Force
  Write-Host "OK: $ZipPath" -ForegroundColor Green
}
finally {
  Remove-Item -LiteralPath $Temp -Recurse -Force -ErrorAction SilentlyContinue
}
