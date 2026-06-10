$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function New-HarIcon {
  param([int]$Size, [string]$Path)

  $bmp = New-Object System.Drawing.Bitmap $Size, $Size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::FromArgb(255, 21, 101, 192))

  $margin = [Math]::Max(2, [int]($Size * 0.12))
  $penWidth = [Math]::Max(1.0, $Size / 16.0)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), $penWidth
  $nodeR = [Math]::Max(2, [int]($Size * 0.09))

  $n0 = @{ X = $margin + $nodeR; Y = $Size - $margin - $nodeR }
  $n1 = @{ X = [int]($Size * 0.35); Y = [int]($Size * 0.28) + $nodeR }
  $n2 = @{ X = $Size - $margin - $nodeR; Y = [int]($Size * 0.22) + $nodeR }
  $n3 = @{ X = [int]($Size * 0.62); Y = $Size - $margin - $nodeR }

  $g.DrawLine($pen, $n0.X, $n0.Y, $n1.X, $n1.Y)
  $g.DrawLine($pen, $n1.X, $n1.Y, $n2.X, $n2.Y)
  $g.DrawLine($pen, $n1.X, $n1.Y, $n3.X, $n3.Y)
  $g.DrawLine($pen, $n2.X, $n2.Y, $n3.X, $n3.Y)

  $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
  foreach ($n in @($n0, $n1, $n2, $n3)) {
    $g.FillEllipse($brush, $n.X - $nodeR, $n.Y - $nodeR, $nodeR * 2, $nodeR * 2)
  }

  $recW = [Math]::Max(3, [int]($Size * 0.11))
  $recH = [Math]::Max(3, [int]($Size * 0.11))
  $recBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 198, 40, 40))
  $g.FillEllipse($recBrush, $Size - $margin - $recW, $margin, $recW, $recH)

  $recBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 198, 40, 40))
  $g.FillEllipse($recBrush, $Size - $margin - $recW, $margin, $recW, $recH)

  if ($Size -ge 48) {
    $fontSize = [Math]::Max(8, [int]($Size * 0.2))
    try {
      $font = New-Object System.Drawing.Font ([System.Drawing.FontFamily]::GenericSansSerif), $fontSize, [System.Drawing.FontStyle]::Bold
    } catch {
      $font = [System.Drawing.SystemFonts]::DefaultFont
    }
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
    $rect = New-Object System.Drawing.RectangleF 0, ([int]($Size * 0.52)), $Size, ([int]($Size * 0.38))
    $g.DrawString('HAR', $font, $brush, $rect, $sf)
    $font.Dispose()
  }

  $dir = Split-Path $Path -Parent
  if ($dir -and -not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }

  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)

  $g.Dispose()
  $bmp.Dispose()
  $pen.Dispose()
  $brush.Dispose()
  $recBrush.Dispose()
}

$iconsDir = Join-Path (Split-Path $PSScriptRoot -Parent) 'icons'
New-Item -ItemType Directory -Path $iconsDir -Force | Out-Null

New-HarIcon 16 (Join-Path $iconsDir 'icon16.png')
New-HarIcon 48 (Join-Path $iconsDir 'icon48.png')
New-HarIcon 128 (Join-Path $iconsDir 'icon128.png')
Write-Host "Icons: $iconsDir"
