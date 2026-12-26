<#
  ChatStrategist - 前台窗口截图 + Windows 自带 OCR (Windows.Media.Ocr)
  用法:
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win-capture-ocr.ps1 -OutJson out.json [-OutDir dir] [-ExcludePid 1234] [-Hwnd 123456] [-CropTop 0.06] [-CropBottom 0.08] [-CropLeft 0] [-CropRight 0] [-Lang zh-Hans-CN]
  输出: JSON 写入 -OutJson 指定的文件(UTF-8 无 BOM)。ok=true 时包含 window / image / lines。
  说明: 不依赖任何聊天软件的 API —— 只要窗口能截屏就能识别,所以"任意聊天程序"通用。
#>
param(
  [string]$OutJson = "",
  [string]$OutDir = "$env:TEMP\chat-wingman",
  [int]$ExcludePid = 0,
  [long]$Hwnd = 0,
  [double]$CropTop = 0,
  [double]$CropBottom = 0,
  [double]$CropLeft = 0,
  [double]$CropRight = 0,
  [string]$Lang = "zh-Hans-CN"
)

$ErrorActionPreference = 'Stop'
$started = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()

function Write-Result($obj) {
  $json = $obj | ConvertTo-Json -Depth 8 -Compress
  if ($OutJson) {
    [IO.File]::WriteAllText($OutJson, $json, [Text.UTF8Encoding]::new($false))
  } else {
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    Write-Output $json
  }
}

try {
  Add-Type -AssemblyName System.Drawing
  Add-Type -AssemblyName System.Runtime.WindowsRuntime

  Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class WingmanWin32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out RECT r, int size);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

  # 让截图坐标与窗口矩形都按物理像素计算(高分屏不糊、不偏移)
  try { [WingmanWin32]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {
    try { [WingmanWin32]::SetProcessDPIAware() | Out-Null } catch {}
  }

  New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

  # ---- 1. 定位目标窗口 ----
  $h = [IntPtr]::Zero
  if ($Hwnd -ne 0) {
    $h = [IntPtr]$Hwnd
  } else {
    $h = [WingmanWin32]::GetForegroundWindow()
    $fgPid = [uint32]0
    [WingmanWin32]::GetWindowThreadProcessId($h, [ref]$fgPid) | Out-Null
    if ($ExcludePid -ne 0 -and [int]$fgPid -eq $ExcludePid) {
      # 前台是自己(悬浮面板)时,回退到上一次识别过的外部窗口
      $statePath = Join-Path $OutDir 'last-hwnd.txt'
      if (Test-Path $statePath) {
        $saved = [long]((Get-Content $statePath -Raw).Trim())
        if ($saved -ne 0) { $h = [IntPtr]$saved }
      }
    }
  }
  if ($h -eq [IntPtr]::Zero) { throw "没有找到前台窗口" }
  if (-not [WingmanWin32]::IsWindowVisible($h)) { throw "目标窗口不可见(可能已最小化)" }
  if ([WingmanWin32]::IsIconic($h)) { throw "目标窗口已最小化,请先还原再识别" }

  $titleSb = New-Object System.Text.StringBuilder 512
  [WingmanWin32]::GetWindowText($h, $titleSb, 512) | Out-Null
  $title = $titleSb.ToString()

  $pid2 = [uint32]0
  [WingmanWin32]::GetWindowThreadProcessId($h, [ref]$pid2) | Out-Null
  $procName = ""
  try { $procName = (Get-Process -Id ([int]$pid2) -ErrorAction Stop).ProcessName } catch {}

  $r = New-Object WingmanWin32+RECT
  $dwmOk = $false
  try {
    $hr = [WingmanWin32]::DwmGetWindowAttribute($h, 9, [ref]$r, [System.Runtime.InteropServices.Marshal]::SizeOf([type][WingmanWin32+RECT]))
    if ($hr -eq 0 -and $r.Right -gt $r.Left -and $r.Bottom -gt $r.Top) { $dwmOk = $true }
  } catch {}
  if (-not $dwmOk) { [WingmanWin32]::GetWindowRect($h, [ref]$r) | Out-Null }

  $w = $r.Right - $r.Left
  $hh = $r.Bottom - $r.Top
  if ($w -le 0 -or $hh -le 0) { throw "窗口尺寸异常($w x $hh)" }

  # ---- 2. 截取窗口区域 ----
  $bmp = New-Object System.Drawing.Bitmap $w, $hh
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try { $g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size $w, $hh)) } finally { $g.Dispose() }

  # 可选裁剪(按比例去掉标题栏/输入框/侧栏等噪声区域)
  $cl = [int][math]::Floor($w * $CropLeft)
  $cr = [int][math]::Floor($w * $CropRight)
  $ct = [int][math]::Floor($hh * $CropTop)
  $cb = [int][math]::Floor($hh * $CropBottom)
  if (($cl + $cr + $ct + $cb) -gt 0) {
    $cw = $w - $cl - $cr
    $ch = $hh - $ct - $cb
    if ($cw -gt 16 -and $ch -gt 16) {
      $cropRect = New-Object System.Drawing.Rectangle $cl, $ct, $cw, $ch
      $cropped = $bmp.Clone($cropRect, $bmp.PixelFormat)
      $bmp.Dispose()
      $bmp = $cropped
      $w = $cw
      $hh = $ch
    }
  }

  $png = Join-Path $OutDir ("shot-{0}.png" -f $started)
  $bmp.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)

  # 记住这个外部窗口,供下次前台是自己时回退
  try { [IO.File]::WriteAllText((Join-Path $OutDir 'last-hwnd.txt'), $h.ToInt64().ToString()) } catch {}

  # ---- 3. Windows.Media.Ocr ----
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
  function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
  }

  [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
  [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
  [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null

  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($png)) ([Windows.Storage.StorageFile])
  $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $sbmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if ($null -eq $engine) {
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language $Lang))
  }
  if ($null -eq $engine) { throw "系统没有可用的 OCR 语言包(需要 zh-Hans-CN)" }

  $result = Await ($engine.RecognizeAsync($sbmp)) ([Windows.Media.Ocr.OcrResult])

  $lines = New-Object System.Collections.ArrayList
  foreach ($ln in $result.Lines) {
    $minX = [double]::MaxValue; $minY = [double]::MaxValue
    $maxX = [double]::MinValue; $maxY = [double]::MinValue
    foreach ($wd in $ln.Words) {
      $b = $wd.BoundingRect
      if ($b.X -lt $minX) { $minX = $b.X }
      if ($b.Y -lt $minY) { $minY = $b.Y }
      if (($b.X + $b.Width) -gt $maxX) { $maxX = $b.X + $b.Width }
      if (($b.Y + $b.Height) -gt $maxY) { $maxY = $b.Y + $b.Height }
    }
    if ($minX -eq [double]::MaxValue) { continue }
    [void]$lines.Add(@{
      text = $ln.Text
      x    = [int][math]::Round($minX)
      y    = [int][math]::Round($minY)
      w    = [int][math]::Round($maxX - $minX)
      h    = [int][math]::Round($maxY - $minY)
    })
  }

  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  Write-Result @{
    ok     = $true
    window = @{ title = $title; process = $procName; pid = [int]$pid2; hwnd = $h.ToInt64().ToString(); rect = @{ left = $r.Left; top = $r.Top; width = $w; height = $hh } }
    image  = @{ path = $png; width = $w; height = $hh }
    ocr    = @{ engine = "Windows.Media.Ocr"; lang = $engine.RecognizerLanguage.LanguageTag; elapsedMs = ($now - $started) }
    lines  = $lines
    totalMs = ($now - $started)
  }
  exit 0
}
catch {
  $msg = $_.Exception.Message
  $obj = @{ ok = $false; error = $msg; totalMs = ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - $started) }
  try { Write-Result $obj } catch { Write-Output ('{"ok":false,"error":"' + ($msg -replace '"', "'") + '"}') }
  exit 1
}
