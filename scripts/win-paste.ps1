<#
  激活指定窗口并模拟 Ctrl+V 粘贴剪贴板内容。
  用法: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\win-paste.ps1 -Hwnd 123456
#>
param([long]$Hwnd = 0)

$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WingmanPasteWin32 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
}
"@

if ($Hwnd -eq 0) { exit 1 }
$h = [IntPtr]$Hwnd

try {
  if ([WingmanPasteWin32]::IsIconic($h)) { [WingmanPasteWin32]::ShowWindow($h, 9) | Out-Null }
  # 让 SetForegroundWindow 尽量成功:临时 attach 当前前台线程
  $fg = [WingmanPasteWin32]::GetForegroundWindow()
  $fgPid = [uint32]0
  $fgThread = [WingmanPasteWin32]::GetWindowThreadProcessId($fg, [ref]$fgPid)
  $cur = [WingmanPasteWin32]::GetCurrentThreadId()
  if ($fgThread -ne 0 -and $fgThread -ne $cur) {
    [WingmanPasteWin32]::AttachThreadInput($cur, $fgThread, $true) | Out-Null
  }
  [WingmanPasteWin32]::BringWindowToTop($h) | Out-Null
  [WingmanPasteWin32]::SetForegroundWindow($h) | Out-Null
  if ($fgThread -ne 0 -and $fgThread -ne $cur) {
    [WingmanPasteWin32]::AttachThreadInput($cur, $fgThread, $false) | Out-Null
  }
  Start-Sleep -Milliseconds 180
  $ws = New-Object -ComObject WScript.Shell
  $ws.SendKeys('^v')
  exit 0
} catch {
  Write-Output $_.Exception.Message
  exit 1
}
