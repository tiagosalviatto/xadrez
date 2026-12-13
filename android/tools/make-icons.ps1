<#
.SYNOPSIS
    Regenerates the launcher icons in res\mipmap-*: a white chess knight (U+265E,
    Segoe UI Symbol) on the dark background from res\values\colors.xml.

.DESCRIPTION
    ic_launcher.png    legacy icon (48..192 px): rounded dark square + knight.
    ic_launcher_fg.png adaptive foreground (108..432 px): knight only, on transparent,
                       inside the 66/108 safe zone (also used as the monochrome layer).
    Windows PowerShell 5.1 + System.Drawing. Keep this file ASCII-only.

.EXAMPLE
    .\tools\make-icons.ps1
#>
[CmdletBinding()]
param(
    [string]$Background = '#14181F',
    [string]$Foreground = '#FFFFFF',
    [string]$FontName = 'Segoe UI Symbol'
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$Res = Join-Path (Split-Path -Parent $PSScriptRoot) 'res'
$knight = [string][char]0x265E # BLACK CHESS KNIGHT: the filled glyph, drawn in white

$family = New-Object System.Drawing.FontFamily($FontName)

# Outline of the glyph, normalised later to the target box.
function New-KnightPath {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $format = [System.Drawing.StringFormat]::GenericTypographic
    $path.AddString($knight, $family, [int][System.Drawing.FontStyle]::Regular, 1000.0,
        (New-Object System.Drawing.PointF(0, 0)), $format)
    return $path
}

# Scales + centres the knight so its larger side is $box pixels, centred at ($cx, $cy).
function Add-Knight([System.Drawing.Graphics]$g, [float]$box, [float]$cx, [float]$cy, [System.Drawing.Color]$color) {
    $path = New-KnightPath
    try {
        $b = $path.GetBounds()
        $scale = $box / [Math]::Max($b.Width, $b.Height)
        $m = New-Object System.Drawing.Drawing2D.Matrix
        $m.Translate($cx, $cy)
        $m.Scale($scale, $scale)
        $m.Translate(-($b.X + $b.Width / 2), -($b.Y + $b.Height / 2))
        $path.Transform($m)
        $brush = New-Object System.Drawing.SolidBrush($color)
        $g.FillPath($brush, $path)
        $brush.Dispose()
        $m.Dispose()
    } finally {
        $path.Dispose()
    }
}

function New-Canvas([int]$size) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)
    return @($bmp, $g)
}

$bg = [System.Drawing.ColorTranslator]::FromHtml($Background)
$fg = [System.Drawing.ColorTranslator]::FromHtml($Foreground)

$densities = @(
    @{ Dir = 'mipmap-mdpi'; Legacy = 48; Adaptive = 108 },
    @{ Dir = 'mipmap-hdpi'; Legacy = 72; Adaptive = 162 },
    @{ Dir = 'mipmap-xhdpi'; Legacy = 96; Adaptive = 216 },
    @{ Dir = 'mipmap-xxhdpi'; Legacy = 144; Adaptive = 324 },
    @{ Dir = 'mipmap-xxxhdpi'; Legacy = 192; Adaptive = 432 }
)

foreach ($d in $densities) {
    $dir = Join-Path $Res $d.Dir
    New-Item -ItemType Directory -Path $dir -Force | Out-Null

    # Legacy: rounded square (Android < 8 shows it as is).
    $s = $d.Legacy
    $canvas = New-Canvas $s
    $bmp = $canvas[0]; $g = $canvas[1]
    try {
        $r = [float]($s * 0.18)
        $rect = New-Object System.Drawing.RectangleF(0, 0, $s, $s)
        $rr = New-Object System.Drawing.Drawing2D.GraphicsPath
        $rr.AddArc($rect.X, $rect.Y, 2 * $r, 2 * $r, 180, 90)
        $rr.AddArc($rect.Right - 2 * $r, $rect.Y, 2 * $r, 2 * $r, 270, 90)
        $rr.AddArc($rect.Right - 2 * $r, $rect.Bottom - 2 * $r, 2 * $r, 2 * $r, 0, 90)
        $rr.AddArc($rect.X, $rect.Bottom - 2 * $r, 2 * $r, 2 * $r, 90, 90)
        $rr.CloseFigure()
        $bgBrush = New-Object System.Drawing.SolidBrush($bg)
        $g.FillPath($bgBrush, $rr)
        $bgBrush.Dispose(); $rr.Dispose()
        Add-Knight $g ($s * 0.70) ($s / 2) ($s / 2) $fg
        $bmp.Save((Join-Path $dir 'ic_launcher.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $g.Dispose(); $bmp.Dispose()
    }

    # Adaptive foreground: knight only, ~56/108 tall (safe zone is a 66/108 circle).
    $s = $d.Adaptive
    $canvas = New-Canvas $s
    $bmp = $canvas[0]; $g = $canvas[1]
    try {
        Add-Knight $g ($s * 56 / 108) ($s / 2) ($s / 2) $fg
        $bmp.Save((Join-Path $dir 'ic_launcher_fg.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $g.Dispose(); $bmp.Dispose()
    }
    Write-Host "$($d.Dir): ic_launcher $($d.Legacy)px, ic_launcher_fg $($d.Adaptive)px"
}
$family.Dispose()
