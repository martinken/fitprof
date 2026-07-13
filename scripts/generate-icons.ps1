Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$output = Join-Path $PSScriptRoot '..\public\icons'
[System.IO.Directory]::CreateDirectory($output) | Out-Null

function New-FitProfIcon([int]$size, [string]$name, [bool]$maskable = $false) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $background = [System.Drawing.ColorTranslator]::FromHtml('#101315')
  $panel = [System.Drawing.ColorTranslator]::FromHtml('#1b211e')
  $accent = [System.Drawing.ColorTranslator]::FromHtml('#caff63')
  $graphics.Clear($background)
  $margin = if ($maskable) { [int]($size * .20) } else { [int]($size * .11) }
  $graphics.FillEllipse([System.Drawing.SolidBrush]::new($panel), $margin, $margin, $size - 2 * $margin, $size - 2 * $margin)
  $pen = [System.Drawing.Pen]::new($accent, [Math]::Max(2, $size * .035))
  $graphics.DrawEllipse($pen, $margin, $margin, $size - 2 * $margin, $size - 2 * $margin)
  $font = [System.Drawing.Font]::new('Arial', $size * .48, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $format = [System.Drawing.StringFormat]::new()
  $format.Alignment = [System.Drawing.StringAlignment]::Center
  $format.LineAlignment = [System.Drawing.StringAlignment]::Center
  $graphics.DrawString('F', $font, [System.Drawing.SolidBrush]::new($accent), [System.Drawing.RectangleF]::new(0, -$size * .015, $size, $size), $format)
  $bitmap.Save((Join-Path $output $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $format.Dispose(); $font.Dispose(); $pen.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}

New-FitProfIcon 192 'icon-192.png'
New-FitProfIcon 512 'icon-512.png'
New-FitProfIcon 512 'icon-maskable-512.png' $true
New-FitProfIcon 180 'apple-touch-icon.png'
