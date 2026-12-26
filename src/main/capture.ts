import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from 'electron'
import type { CaptureResult, CropConfig } from '../shared/types'

function scriptPath(name: string): string {
  // 打包后 scripts 通过 extraResources 放到 resources/scripts
  if (app.isPackaged) return join(process.resourcesPath, 'scripts', name)
  return join(app.getAppPath(), 'scripts', name)
}

function runPowerShell(script: string, args: string[], timeoutMs = 30000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err: any, stdout, stderr) => {
        resolve({
          code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
          stdout: String(stdout || ''),
          stderr: String(stderr || '')
        })
      }
    )
  })
}

/** 截取窗口(默认前台窗口) + Windows OCR,返回结构化结果 */
export async function captureAndOcr(crop: CropConfig, hwnd?: string): Promise<CaptureResult> {
  const outDir = join(tmpdir(), 'chat-wingman')
  mkdirSync(outDir, { recursive: true })
  const outJson = join(outDir, `ocr-${Date.now()}.json`)

  const args = [
    '-OutJson', outJson,
    '-OutDir', outDir,
    '-ExcludePid', String(process.pid),
    '-CropTop', String(crop.top || 0),
    '-CropBottom', String(crop.bottom || 0),
    '-CropLeft', String(crop.left || 0),
    '-CropRight', String(crop.right || 0)
  ]
  if (hwnd) args.push('-Hwnd', hwnd)

  const r = await runPowerShell(scriptPath('win-capture-ocr.ps1'), args)

  let result: CaptureResult | null = null
  if (existsSync(outJson)) {
    try {
      result = JSON.parse(readFileSync(outJson, 'utf8')) as CaptureResult
    } catch {
      result = null
    }
    try {
      rmSync(outJson, { force: true })
    } catch {
      /* ignore */
    }
  }

  if (result) return result
  return {
    ok: false,
    error: r.stderr.trim() || r.stdout.trim() || `识别脚本执行失败 (exit ${r.code})`
  }
}

/** 激活指定窗口并模拟 Ctrl+V */
export async function pasteToWindow(hwnd: string): Promise<boolean> {
  if (!hwnd) return false
  const r = await runPowerShell(scriptPath('win-paste.ps1'), ['-Hwnd', hwnd], 8000)
  return r.code === 0
}

/** 向指定窗口发鼠标滚轮(正数 = 向上翻,负数 = 向下翻),用于加载更多聊天上下文 */
export async function scrollWindow(hwnd: string, notches: number): Promise<boolean> {
  if (!hwnd || !notches) return false
  const r = await runPowerShell(scriptPath('win-scroll.ps1'), ['-Hwnd', hwnd, '-Notches', String(notches)], 8000)
  return r.code === 0
}
