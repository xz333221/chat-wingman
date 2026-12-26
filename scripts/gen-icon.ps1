# 生成应用图标 resources/icon.png (256x256) 和托盘图标 resources/tray.png (32x32)
Add-Type -AssemblyName System.Drawing

function New-IconBitmap([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)

  # 圆角背景
  $pad = [float]($size * 0.04)
  $r = [float]($size * 0.22)
  $rect = New-Object System.Drawing.RectangleF $pad, $pad, ($size - 2 * $pad), ($size - 2 * $pad)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($rect.X, $rect.Y, $d, $d, 180, 90)
  $path.AddArc($rect.Right - $d, $rect.Y, $d, $d, 270, 90)
  $path.AddArc($rect.Right - $d, $rect.Bottom - $d, $d, $d, 0, 90)
  $path.AddArc($rect.X, $rect.Bottom - $d, $d, $d, 90, 90)
  $path.CloseFigure()

  $c1 = [System.Drawing.Color]::FromArgb(255, 24, 200, 140)
  $c2 = [System.Drawing.Color]::FromArgb(255, 30, 140, 190)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, $c1, $c2, 45
  $g.FillPath($brush, $path)

  # 聊天气泡
  $white = [System.Drawing.Color]::FromArgb(255, 255, 255, 255)
  $wb = New-Object System.Drawing.SolidBrush $white
  $bw = [float]($size * 0.56)
  $bh = [float]($size * 0.40)
  $bx = [float](($size - $bw) / 2)
  $by = [float]($size * 0.22)
  $br = [float]($size * 0.12)
  $bp = New-Object System.Drawing.Drawing2D.GraphicsPath
  $bd = $br * 2
  $bp.AddArc($bx, $by, $bd, $bd, 180, 90)
  $bp.AddArc($bx + $bw - $bd, $by, $bd, $bd, 270, 90)
  $bp.AddArc($bx + $bw - $bd, $by + $bh - $bd, $bd, $bd, 0, 90)
  $bp.AddArc($bx, $by + $bh - $bd, $bd, $bd, 90, 90)
  $bp.CloseFigure()
  $g.FillPath($wb, $bp)

  # 气泡尾巴
  $tail = New-Object System.Drawing.PointF[] 3
  $tail[0] = New-Object System.Drawing.PointF ([float]($bx + $bw * 0.22)), ([float]($by + $bh - 1))
  $tail[1] = New-Object System.Drawing.PointF ([float]($bx + $bw * 0.12)), ([float]($by + $bh + $size * 0.14))
  $tail[2] = New-Object System.Drawing.PointF ([float]($bx + $bw * 0.48)), ([float]($by + $bh - 1))
  $g.FillPolygon($wb, $tail)

  # 三个点
  $dotBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 24, 170, 150))
  $dr = [float]($size * 0.045)
  foreach ($k in 0.3, 0.5, 0.7) {
    $cx = [float]($bx + $bw * $k - $dr)
    $cy = [float]($by + $bh / 2 - $dr)
    $g.FillEllipse($dotBrush, $cx, $cy, [float]($dr * 2), [float]($dr * 2))
  }

  # 闪光星(右上角)
  $sx = [float]($size * 0.76)
  $sy = [float]($size * 0.20)
  $sr = [float]($size * 0.11)
  $star = New-Object System.Drawing.PointF[] 8
  $star[0] = New-Object System.Drawing.PointF $sx, ($sy - $sr)
  $star[1] = New-Object System.Drawing.PointF ($sx + $sr * 0.28), ($sy - $sr * 0.28)
  $star[2] = New-Object System.Drawing.PointF ($sx + $sr), $sy
  $star[3] = New-Object System.Drawing.PointF ($sx + $sr * 0.28), ($sy + $sr * 0.28)
  $star[4] = New-Object System.Drawing.PointF $sx, ($sy + $sr)
  $star[5] = New-Object System.Drawing.PointF ($sx - $sr * 0.28), ($sy + $sr * 0.28)
  $star[6] = New-Object System.Drawing.PointF ($sx - $sr), $sy
  $star[7] = New-Object System.Drawing.PointF ($sx - $sr * 0.28), ($sy - $sr * 0.28)
  $sb = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 232, 120))
  $g.FillPolygon($sb, $star)

  $g.Dispose()
  return $bmp
}

$outDir = Join-Path $PSScriptRoot '..\resources'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$b256 = New-IconBitmap 256
$b256.Save((Join-Path $outDir 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$b256.Dispose()

$b32 = New-IconBitmap 32
$b32.Save((Join-Path $outDir 'tray.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$b32.Dispose()

Write-Output "icons generated -> $outDir"
