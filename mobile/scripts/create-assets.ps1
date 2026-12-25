Add-Type -AssemblyName System.Drawing

$assetDir = Join-Path $PSScriptRoot '..\assets'
New-Item -ItemType Directory -Force -Path $assetDir | Out-Null

function New-SehPng([string]$path, [int]$size, [bool]$transparent) {
  $bitmap = New-Object System.Drawing.Bitmap($size, $size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  if ($transparent) {
    $graphics.Clear([System.Drawing.Color]::Transparent)
  } else {
    $graphics.Clear([System.Drawing.Color]::FromArgb(25, 118, 210))
  }
  $margin = [int]($size * 0.12)
  $graphics.FillEllipse((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)), $margin, $margin, $size - (2 * $margin), $size - (2 * $margin))
  $font = New-Object System.Drawing.Font('Arial', [single]($size * 0.24), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(25, 118, 210))
  $text = 'SEH'
  $measure = $graphics.MeasureString($text, $font)
  $graphics.DrawString($text, $font, $brush, ($size - $measure.Width) / 2, ($size - $measure.Height) / 2)
  $accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(46, 125, 50))
  $graphics.FillRectangle($accent, [int]($size * 0.29), [int]($size * 0.72), [int]($size * 0.42), [int]($size * 0.04))
  $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $accent.Dispose(); $brush.Dispose(); $font.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}

New-SehPng (Join-Path $assetDir 'icon.png') 1024 $false
New-SehPng (Join-Path $assetDir 'splash.png') 1280 $false
New-SehPng (Join-Path $assetDir 'adaptive-icon.png') 1024 $true
New-SehPng (Join-Path $assetDir 'favicon.png') 64 $false
