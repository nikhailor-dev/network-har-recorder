# Compose Chrome Web Store screenshots (1280x800) with neutral background.
param(
    [string]$SourceDir = "$env:USERPROFILE\Downloads",
    [string]$OutDir = (Join-Path $PSScriptRoot "..\docs\cws-screenshots")
)

Add-Type -AssemblyName System.Drawing

$TargetW = 1280
$TargetH = 800
$Bg = [System.Drawing.Color]::FromArgb(255, 241, 243, 244) # Chrome-like light gray

function New-Canvas {
    param([int]$Width, [int]$Height, [System.Drawing.Color]$Background)
    $canvas = New-Object System.Drawing.Bitmap $Width, $Height
    $g = [System.Drawing.Graphics]::FromImage($canvas)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear($Background)
    return @{ Canvas = $canvas; Graphics = $g }
}

function Save-Png {
    param(
        [System.Drawing.Bitmap]$Bitmap,
        [string]$Path
    )
    $dir = Split-Path $Path -Parent
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    $Bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
}

function Compose-Centered {
    param(
        [string]$InputPath,
        [string]$OutputPath,
        [double]$Scale = 1.0
    )
    $src = [System.Drawing.Image]::FromFile($InputPath)
    try {
        $w = [int][Math]::Round($src.Width * $Scale)
        $h = [int][Math]::Round($src.Height * $Scale)
        $frame = New-Canvas -Width $TargetW -Height $TargetH -Background $Bg
        try {
            $x = [int](($TargetW - $w) / 2)
            $y = [int](($TargetH - $h) / 2)
            $frame.Graphics.DrawImage($src, $x, $y, $w, $h)
            Save-Png -Bitmap $frame.Canvas -Path $OutputPath
            Write-Host "OK $OutputPath (${w}x${h} on ${TargetW}x${TargetH})"
        }
        finally {
            $frame.Graphics.Dispose()
            $frame.Canvas.Dispose()
        }
    }
    finally {
        $src.Dispose()
    }
}

function Compose-FitWidth {
    param(
        [string]$InputPath,
        [string]$OutputPath
    )
    $src = [System.Drawing.Image]::FromFile($InputPath)
    try {
        $scale = $TargetW / $src.Width
        $w = $TargetW
        $h = [int][Math]::Round($src.Height * $scale)
        if ($h -gt $TargetH) {
            $scale = $TargetH / $src.Height
            $h = $TargetH
            $w = [int][Math]::Round($src.Width * $scale)
        }
        $frame = New-Canvas -Width $TargetW -Height $TargetH -Background $Bg
        try {
            $x = [int](($TargetW - $w) / 2)
            $y = [int](($TargetH - $h) / 2)
            $frame.Graphics.DrawImage($src, $x, $y, $w, $h)
            Save-Png -Bitmap $frame.Canvas -Path $OutputPath
            Write-Host "OK $OutputPath (${w}x${h} on ${TargetW}x${TargetH})"
        }
        finally {
            $frame.Graphics.Dispose()
            $frame.Canvas.Dispose()
        }
    }
    finally {
        $src.Dispose()
    }
}

$OutDir = [System.IO.Path]::GetFullPath($OutDir)
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

Compose-Centered -InputPath (Join-Path $SourceDir "popup.png") -OutputPath (Join-Path $OutDir "01-popup-1280x800.png") -Scale 1.55
Compose-FitWidth -InputPath (Join-Path $SourceDir "viewer.png") -OutputPath (Join-Path $OutDir "02-viewer-1280x800.png")
Compose-FitWidth -InputPath (Join-Path $SourceDir "Settings.png") -OutputPath (Join-Path $OutDir "03-settings-1280x800.png")

Write-Host "Saved to $OutDir"
