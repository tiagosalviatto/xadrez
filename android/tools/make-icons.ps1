<#
.SYNOPSIS
    Regenerates the launcher icons in res\mipmap-*: a stylized gold chess knight
    (drawn here as vector paths, no font) on the game's dark background with a
    faint checkerboard.

.DESCRIPTION
    ic_launcher.png    legacy icon (48..192 px): rounded dark square + checkerboard + knight.
    ic_launcher_bg.png adaptive background (108..432 px): dark checkerboard, full bleed.
    ic_launcher_fg.png adaptive foreground (108..432 px): knight only, on transparent,
                       inside the 66/108 safe zone (also used as the monochrome layer:
                       the system tints its alpha for themed icons).
    Colours: --bg #0f1115 / --panel #171a21 / --accent #f2c14e from styles.css.
    The knight is our own drawing (cubic Beziers in a 100x100 box below), so the
    icon carries no third-party font or artwork.
    Windows PowerShell 5.1 + System.Drawing. Keep this file ASCII-only.

.EXAMPLE
    .\tools\make-icons.ps1
#>
[CmdletBinding()]
param(
    [string]$Background = '#0f1115',
    [string]$Checker = '#191d26',
    [string]$Foreground = '#f2c14e',
    [string]$Shade = '#c9982f'
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$Res = Join-Path (Split-Path -Parent $PSScriptRoot) 'res'

function P([float]$x, [float]$y) { New-Object System.Drawing.PointF($x, $y) }

# The knight in a 100x100 design box (y down), head facing left. Three separate
# figures (head+neck, collar, base) that never overlap, so the Alternate fill
# mode only punches the eye and the mane notches out of the head.
function New-KnightPath {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath([System.Drawing.Drawing2D.FillMode]::Alternate)

    # Head + neck (clockwise from the front of the neck, on top of the collar).
    $path.StartFigure()
    $path.AddBezier((P 30 79), (P 29 70), (P 35 63), (P 44 57))      # throat up to the jaw
    $path.AddBezier((P 44 57), (P 37 58), (P 30 60), (P 24 60))      # under the jaw to the chin
    $path.AddBezier((P 24 60), (P 18 60), (P 13 56), (P 13 50))      # chin to the muzzle
    $path.AddBezier((P 13 50), (P 13 45), (P 15 42), (P 19 39))      # muzzle front
    $path.AddBezier((P 19 39), (P 26 32), (P 32 24), (P 40 17))      # face line up to the forehead
    $path.AddLine((P 40 17), (P 44 5))                               # ear, front edge
    $path.AddLine((P 44 5), (P 53 14))                               # ear, back edge
    $path.AddBezier((P 53 14), (P 68 15), (P 80 28), (P 81 47))      # crest of the mane
    $path.AddBezier((P 81 47), (P 82 60), (P 78 70), (P 74 79))      # back of the neck
    $path.CloseFigure()

    # Eye (a hole in the head).
    $path.AddEllipse(35.5, 30.5, 6.0, 6.0)

    # Collar and base (rounded bars under the neck).
    Add-RoundRect $path 27 81 48 6 3
    Add-RoundRect $path 23 89 56 8 3.5
    return $path
}

function Add-RoundRect($path, [float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $path.StartFigure()
    $path.AddArc($x, $y, 2 * $r, 2 * $r, 180, 90)
    $path.AddArc($x + $w - 2 * $r, $y, 2 * $r, 2 * $r, 270, 90)
    $path.AddArc($x + $w - 2 * $r, $y + $h - 2 * $r, 2 * $r, 2 * $r, 0, 90)
    $path.AddArc($x, $y + $h - 2 * $r, 2 * $r, 2 * $r, 90, 90)
    $path.CloseFigure()
}

# Mane: three short dark strokes along the crest (drawn after the fill).
function New-ManePath {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.StartFigure(); $path.AddBezier((P 58 22), (P 63 26), (P 66 31), (P 67 37))
    $path.StartFigure(); $path.AddBezier((P 63 38), (P 67 43), (P 69 49), (P 69 55))
    $path.StartFigure(); $path.AddBezier((P 64 56), (P 67 61), (P 68 66), (P 67 72))
    return $path
}

# Maps the 100x100 design box so that its larger drawn side is $box px, centred at ($cx, $cy).
function Get-KnightMatrix([float]$box, [float]$cx, [float]$cy) {
    $probe = New-KnightPath
    $b = $probe.GetBounds()
    $probe.Dispose()
    $scale = $box / [Math]::Max($b.Width, $b.Height)
    $m = New-Object System.Drawing.Drawing2D.Matrix
    $m.Translate($cx, $cy)
    $m.Scale($scale, $scale)
    $m.Translate(-($b.X + $b.Width / 2), -($b.Y + $b.Height / 2))
    return @($m, $scale)
}

function Add-Knight([System.Drawing.Graphics]$g, [float]$box, [float]$cx, [float]$cy, [bool]$withDetail) {
    $mm = Get-KnightMatrix $box $cx $cy
    $m = $mm[0]; $scale = $mm[1]
    $path = New-KnightPath
    $mane = New-ManePath
    try {
        $path.Transform($m)
        $mane.Transform($m)
        $brush = New-Object System.Drawing.SolidBrush($script:colFg)
        $g.FillPath($brush, $path)
        $brush.Dispose()
        if ($withDetail) {
            # Darker gold mane strokes: only on the coloured icon (the monochrome
            # layer is the same PNG, and the strokes are thin enough not to matter).
            $pen = New-Object System.Drawing.Pen($script:colShade, [float](3.2 * $scale))
            $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
            $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
            $g.DrawPath($pen, $mane)
            $pen.Dispose()
        }
    } finally {
        $path.Dispose(); $mane.Dispose(); $m.Dispose()
    }
}

# 4x4 checkerboard filling the given square (faint: two close dark tones).
function Add-Checker([System.Drawing.Graphics]$g, [float]$x, [float]$y, [float]$size) {
    $cell = $size / 4
    $brush = New-Object System.Drawing.SolidBrush($script:colChecker)
    for ($r = 0; $r -lt 4; $r++) {
        for ($c = 0; $c -lt 4; $c++) {
            if ((($r + $c) % 2) -eq 1) {
                $g.FillRectangle($brush, [float]($x + $c * $cell), [float]($y + $r * $cell), [float]$cell, [float]$cell)
            }
        }
    }
    $brush.Dispose()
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

$script:colBg = [System.Drawing.ColorTranslator]::FromHtml($Background)
$script:colChecker = [System.Drawing.ColorTranslator]::FromHtml($Checker)
$script:colFg = [System.Drawing.ColorTranslator]::FromHtml($Foreground)
$script:colShade = [System.Drawing.ColorTranslator]::FromHtml($Shade)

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
        $rr = New-Object System.Drawing.Drawing2D.GraphicsPath
        $rr.AddArc(0, 0, 2 * $r, 2 * $r, 180, 90)
        $rr.AddArc($s - 2 * $r, 0, 2 * $r, 2 * $r, 270, 90)
        $rr.AddArc($s - 2 * $r, $s - 2 * $r, 2 * $r, 2 * $r, 0, 90)
        $rr.AddArc(0, $s - 2 * $r, 2 * $r, 2 * $r, 90, 90)
        $rr.CloseFigure()
        $bgBrush = New-Object System.Drawing.SolidBrush($script:colBg)
        $g.FillPath($bgBrush, $rr)
        $bgBrush.Dispose()
        $g.SetClip($rr)
        Add-Checker $g 0 0 $s
        $g.ResetClip()
        $rr.Dispose()
        Add-Knight $g ($s * 0.68) ($s / 2) ($s / 2) ($s -ge 72)
        $bmp.Save((Join-Path $dir 'ic_launcher.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $g.Dispose(); $bmp.Dispose()
    }

    # Adaptive background: full bleed (the launcher applies its own mask).
    $s = $d.Adaptive
    $canvas = New-Canvas $s
    $bmp = $canvas[0]; $g = $canvas[1]
    try {
        $g.Clear($script:colBg)
        Add-Checker $g 0 0 $s
        $bmp.Save((Join-Path $dir 'ic_launcher_bg.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $g.Dispose(); $bmp.Dispose()
    }

    # Adaptive foreground: knight only, ~54/108 tall: every corner of the base stays inside the 66/108 safe circle.
    $canvas = New-Canvas $s
    $bmp = $canvas[0]; $g = $canvas[1]
    try {
        Add-Knight $g ($s * 54 / 108) ($s / 2) ($s / 2) $true
        $bmp.Save((Join-Path $dir 'ic_launcher_fg.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $g.Dispose(); $bmp.Dispose()
    }
    Write-Host "$($d.Dir): ic_launcher $($d.Legacy)px, ic_launcher_bg + ic_launcher_fg $($d.Adaptive)px"
}
