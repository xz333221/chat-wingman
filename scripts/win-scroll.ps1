<#
  向指定窗口发送鼠标滚轮事件(用于"向上翻聊天记录"多截几张)。
  正数 Notches = 向上滚(看更早的消息);负数 = 向下滚。
  用法: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win-scroll.ps1 -Hwnd 123456 -Notches 4
#>
param(
  [long]$Hwnd = 0,
  [int]$Notches = 4,
  [double]$X = 0.62,
  [double]$Y = 0.45
)

$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WingmanScrollWin32 {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, int data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  public struct RECT { public int Left, Top, Right, Bottom; }
  public struct POINT { public int X, Y; }
}
"@

if ($Hwnd -eq 0 -or $Notches -eq 0) { exit 0 }
$h = [IntPtr]$Hwnd
if ([WingmanScrollWin32]::IsIconic($h)) { [WingmanScrollWin32]::ShowWindow($h, 9) | Out-Null }

# 确保目标窗口是前台(滚轮事件才会送到它)
$fg = [WingmanScrollWin32]::GetForegroundWindow()
if ($fg -ne $h) {
  $fgPid = [uint32]0
  $fgThread = [WingmanScrollWin32]::GetWindowThreadProcessId($fg, [ref]$fgPid)
  $cur = [WingmanScrollWin32]::GetCurrentThreadId()
  if ($fgThread -ne 0 -and $fgThread -ne $cur) { [WingmanScrollWin32]::AttachThreadInput($cur, $fgThread, $true) | Out-Null }
  [WingmanScrollWin32]::SetForegroundWindow($h) | Out-Null
  if ($fgThread -ne 0 -and $fgThread -ne $cur) { [WingmanScrollWin32]::AttachThreadInput($cur, $fgThread, $false) | Out-Null }
  Start-Sleep -Milliseconds 100
}

$r = New-Object WingmanScrollWin32+RECT
[WingmanScrollWin32]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.Right - $r.Left
$hh = $r.Bottom - $r.Top
if ($w -le 0 -or $hh -le 0) { exit 1 }
$px = [int]($r.Left + $w * $X)
$py = [int]($r.Top + $hh * $Y)

$old = New-Object WingmanScrollWin32+POINT
[WingmanScrollWin32]::GetCursorPos([ref]$old) | Out-Null
[WingmanScrollWin32]::SetCursorPos($px, $py) | Out-Null
Start-Sleep -Milliseconds 60

$dir = if ($Notches -gt 0) { 120 } else { -120 }
for ($i = 0; $i -lt [math]::Abs($Notches); $i++) {
  [WingmanScrollWin32]::mouse_event(0x0800, 0, 0, $dir, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 25
}

# 恢复光标位置
[WingmanScrollWin32]::SetCursorPos($old.X, $old.Y) | Out-Null
Write-Output 'ok'
