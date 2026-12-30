import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, nativeImage, screen, shell, Tray } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { captureAndOcr, pasteToWindow, scrollWindow } from './capture'
import { addHistory, clearHistory, loadConfig, loadHistory, saveConfig } from './config'
import { chatComplete, fetchHubModels, testModel } from './llm'
import { friendlyAppName } from '../shared/defaults'
import {
  buildTranscript,
  dedupeConsecutive,
  mergeMessageBatches,
  parseChatFromLines,
  parsePastedTranscript
} from '../shared/chatParser'
import { isModelConfigured } from '../shared/modelEndpoint'
import { buildPromptMessages, parseSuggestResult } from '../shared/prompt'
import { matchQuotes } from '../shared/quotes'
import type { ModelConfig, PanelState, SaveConfigResult, WingmanConfig, ZenModelOption } from '../shared/types'

const isDev = !app.isPackaged
let panelWin: BrowserWindow | null = null
let settingsWin: BrowserWindow | null = null
let tray: Tray | null = null
let lastHwnd = ''
let lastState: PanelState = { stage: 'idle' }
let busy = false
let quitting = false

/** 改名(ChatWingman 聊天僚机 → ChatStrategist 聊天军师)后,把旧目录的配置/历史搬过来 */
function migrateLegacyUserData(): void {
  try {
    const oldDir = join(app.getPath('appData'), 'ChatWingman')
    const newDir = app.getPath('userData')
    if (oldDir === newDir) return
    if (existsSync(join(newDir, 'config.json'))) return
    for (const f of ['config.json', 'history.json']) {
      const src = join(oldDir, f)
      if (existsSync(src)) {
        mkdirSync(newDir, { recursive: true })
        copyFileSync(src, join(newDir, f))
      }
    }
  } catch {
    /* ignore */
  }
}

function rendererUrl(hash: string): { url?: string; file?: string; hash: string } {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (isDev && devUrl) return { url: `${devUrl}#${hash}`, hash }
  return { file: join(__dirname, '../renderer/index.html'), hash }
}

function loadRenderer(win: BrowserWindow, hash: string): void {
  const r = rendererUrl(hash)
  if (r.url) void win.loadURL(r.url)
  else void win.loadFile(r.file!, { hash })
}

function broadcastState(state: PanelState): void {
  lastState = state
  if (panelWin && !panelWin.isDestroyed()) panelWin.webContents.send('wingman:state', state)
}

/** 把截图文件转成 data URL(面板内预览用),读不到就跳过 */
function pngDataUrls(paths: string[]): string[] {
  const out: string[] = []
  for (const p of paths) {
    try {
      out.push('data:image/png;base64,' + readFileSync(p).toString('base64'))
    } catch {
      /* ignore */
    }
  }
  return out
}

function positionPanel(): void {
  if (!panelWin) return
  const { workArea } = screen.getPrimaryDisplay()
  const [w, h] = panelWin.getSize()
  panelWin.setPosition(workArea.x + workArea.width - w - 16, workArea.y + 64)
}

function createPanelWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 420,
    height: 640,
    minWidth: 340,
    minHeight: 420,
    show: false,
    frame: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  loadRenderer(win, '/panel')
  win.on('close', (e) => {
    // 关闭 = 隐藏到托盘
    if (!quitting) {
      e.preventDefault()
      win.hide()
    }
  })
  win.once('ready-to-show', () => {
    positionPanel()
  })
  return win
}

function createSettingsWindow(): BrowserWindow {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show()
    settingsWin.focus()
    return settingsWin
  }
  settingsWin = new BrowserWindow({
    width: 760,
    height: 700,
    minWidth: 640,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    title: '聊天军师 · 设置',
    backgroundColor: '#f4f3ee',
    icon: iconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  loadRenderer(settingsWin, '/settings')
  settingsWin.once('ready-to-show', () => settingsWin?.show())
  settingsWin.on('closed', () => {
    settingsWin = null
  })
  return settingsWin
}

function iconPath(): string {
  const p = app.isPackaged
    ? join(process.resourcesPath, 'resources', 'icon.png')
    : join(app.getAppPath(), 'resources', 'icon.png')
  return existsSync(p) ? p : ''
}

function iconIcoPath(): string {
  const p = app.isPackaged
    ? join(process.resourcesPath, 'resources', 'icon.ico')
    : join(app.getAppPath(), 'resources', 'icon.ico')
  return existsSync(p) ? p : ''
}

function showPanel(): void {
  if (!panelWin || panelWin.isDestroyed()) panelWin = createPanelWindow()
  positionPanel()
  panelWin.showInactive()
  panelWin.setAlwaysOnTop(true, 'screen-saver')
}

function startupDir(): string {
  return join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
}

/** 开机自启:在启动文件夹里写入/删除快捷方式(打包版用系统登录项) */
function applyAutoStart(enabled: boolean): void {
  try {
    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: !!enabled, name: '聊天军师', path: process.execPath })
      return
    }
    const lnk = join(startupDir(), 'ChatStrategist.lnk')
    if (enabled) {
      mkdirSync(startupDir(), { recursive: true })
      shell.writeShortcutLink(lnk, 'create', {
        target: process.execPath,
        args: `"${app.getAppPath()}"`,
        cwd: app.getAppPath(),
        description: '聊天军师 ChatStrategist（开机自启）',
        icon: iconIcoPath() || iconPath() || process.execPath,
        iconIndex: 0
      })
    } else if (existsSync(lnk)) {
      rmSync(lnk, { force: true })
    }
  } catch {
    /* ignore */
  }
}

function registerHotkey(accel: string): string | null {
  globalShortcut.unregisterAll()
  if (!accel?.trim()) return null
  try {
    const ok = globalShortcut.register(accel.trim(), () => {
      void runCaptureFlow()
    })
    if (!ok) return `快捷键 ${accel} 注册失败(可能被其他程序占用)`
    return null
  } catch (e: any) {
    return `快捷键无效: ${e?.message || e}`
  }
}

async function runCaptureFlow(): Promise<void> {
  if (busy) return
  busy = true
  try {
    const cfg = loadConfig()
    showPanel()
    broadcastState({ stage: 'capturing', message: '正在识别当前聊天窗口…' })

    const cap = await captureAndOcr(cfg.crop)
    if (!cap.ok || !cap.image || !cap.window) {
      broadcastState({ stage: 'error', error: cap.error || '识别失败', message: '识别失败' })
      return
    }
    lastHwnd = cap.window.hwnd
    const appName = friendlyAppName(cap.window.process)
    const messages = parseChatFromLines(cap.lines || [], cap.image.width)
    const transcript = buildTranscript(messages)

    // 截图给面板做预览(data URL);截图文件本身留在临时目录
    const shot = {
      imagePaths: [cap.image.path],
      screenshots: pngDataUrls([cap.image.path])
    }

    if (!messages.length) {
      broadcastState({
        stage: 'error',
        app: appName,
        title: cap.window.title,
        ...shot,
        error: '没有识别到聊天文字。请确认聊天窗口在前台、内容可见,或在设置里调整裁剪区域。'
      })
      return
    }

    if (!isModelConfigured(cfg.model)) {
      broadcastState({
        stage: 'error',
        app: appName,
        title: cap.window.title,
        messages,
        ...shot,
        needSetup: true,
        error: '还没有配置 AI 模型。点右上角「设置」填好模型接口后即可使用。'
      })
      return
    }

    broadcastState({
      stage: 'thinking',
      app: appName,
      title: cap.window.title,
      messages,
      ...shot,
      message: '军师正在思考…'
    })

    const t0 = Date.now()
    const useVision = cfg.vision && shot.screenshots.length > 0
    const matchedQuotes = cfg.useQuotes ? matchQuotes(transcript, 8) : []
    const promptOpts = {
      app: appName,
      title: cap.window.title,
      persona: cfg.persona,
      replyCount: cfg.replyCount,
      maxContextMessages: cfg.maxContextMessages,
      quotes: matchedQuotes.length ? matchedQuotes : undefined,
      withImage: useVision
    }
    let raw: string
    if (useVision) {
      try {
        // 截屏直接给多模态模型:让模型自己看气泡左右判断谁是谁(OCR 文本只作参考)
        raw = await chatComplete(cfg.model, buildPromptMessages(messages, promptOpts), {
          images: [shot.screenshots[0]]
        })
      } catch {
        // 模型不支持图片输入(或请求失败)→ 退回纯文字(本地 OCR 结果)
        raw = await chatComplete(cfg.model, buildPromptMessages(messages, { ...promptOpts, withImage: false }))
      }
    } else {
      raw = await chatComplete(cfg.model, buildPromptMessages(messages, promptOpts))
    }
    const result = parseSuggestResult(raw, Math.max(cfg.replyCount, 3))

    // 截图直传时,模型会顺手返回它整理的对话(左右归属更准),用它替换 OCR 版的对话
    const finalMessages = result.transcript?.length ? result.transcript : messages
    const finalTranscript = buildTranscript(finalMessages)

    if (!result.replies.length) {
      broadcastState({
        stage: 'error',
        app: appName,
        title: cap.window.title,
        messages: finalMessages,
        ...shot,
        error: '模型返回的内容无法解析为回复建议,请重试。'
      })
      return
    }

    broadcastState({
      stage: 'done',
      app: appName,
      title: cap.window.title,
      messages: finalMessages,
      ...shot,
      quotes: matchedQuotes,
      analysis: result.analysis,
      replies: result.replies,
      elapsedMs: Date.now() - t0
    })

    addHistory({
      time: Date.now(),
      app: appName,
      title: cap.window.title,
      transcript: finalTranscript,
      analysis: result.analysis,
      replies: result.replies
    })

    // 开发用:截面板存盘后退出(WINGMAN_SMOKE_LOADMORE=1 先点一下「加载更多上下文」)
    const panelShotPath = process.env.WINGMAN_SMOKE_PANEL_SHOT
    if (panelShotPath && panelWin) {
      setTimeout(async () => {
        try {
          if (process.env.WINGMAN_SMOKE_LOADMORE) {
            const beforeLen = lastState.messages?.length || 0
            await panelWin!.webContents.executeJavaScript(
              "(() => { const b = [...document.querySelectorAll('button')].find(x => (x.textContent || '').includes('加载更多上下文')); if (b) b.click(); return !!b })()"
            )
            const t0 = Date.now()
            while (Date.now() - t0 < 45000) {
              await new Promise((r) => setTimeout(r, 400))
              if ((lastState.stage === 'done' || lastState.stage === 'error') && (lastState.messages?.length || 0) !== beforeLen) break
            }
            await new Promise((r) => setTimeout(r, 300))
          }
          await panelWin!.webContents.executeJavaScript("document.querySelector('.shot-btn')?.click()")
          await new Promise((r) => setTimeout(r, 500))
          const img = await panelWin!.webContents.capturePage()
          writeFileSync(panelShotPath, img.toPNG())
        } catch {
          /* ignore */
        }
        quitting = true
        app.quit()
      }, 800)
    }
  } catch (e: any) {
    broadcastState({ stage: 'error', error: e?.message || String(e) })
  } finally {
    busy = false
  }
}

/**
 * 加载更多上下文:对上次识别的聊天窗口向上滚动几屏,每滚一次截一张 + OCR,
 * 把更早的消息合并到已有消息前面,再重新问一次模型。最后滚回底部恢复聊天视图。
 */
async function loadMoreContext(): Promise<void> {
  if (busy) return
  const cur = lastState
  if (!lastHwnd || cur.stage !== 'done' || !cur.messages?.length) return
  busy = true
  try {
    const cfg = loadConfig()
    let messages = [...cur.messages]
    const imagePaths = [...(cur.imagePaths || [])]
    const screenshots = [...(cur.screenshots || [])]
    const steps = 2
    const notches = 4
    const base = { app: cur.app, title: cur.title }

    broadcastState({ ...base, stage: 'thinking', messages, imagePaths, screenshots, message: '正在向上翻聊天记录…' })

    let scrolled = 0
    for (let s = 0; s < steps; s++) {
      if (!(await scrollWindow(lastHwnd, notches))) break
      scrolled += notches
      await new Promise((r) => setTimeout(r, 420))
      const cap = await captureAndOcr(cfg.crop, lastHwnd)
      if (!cap.ok || !cap.image) break
      const batch = parseChatFromLines(cap.lines || [], cap.image.width)
      if (!batch.length) break
      const before = messages.length
      messages = dedupeConsecutive(mergeMessageBatches(messages, batch))
      if (messages.length === before) break // 没有新消息(已到顶或没滚动)
      imagePaths.push(cap.image.path)
      screenshots.push(...pngDataUrls([cap.image.path]))
      broadcastState({ ...base, stage: 'thinking', messages, imagePaths, screenshots, message: '正在向上翻聊天记录…' })
    }

    // 滚回原来的位置(底部)
    if (scrolled > 0) await scrollWindow(lastHwnd, -scrolled)

    if (messages.length === cur.messages.length) {
      // 没翻出新内容,恢复原结果
      broadcastState(cur)
      return
    }
    if (!isModelConfigured(cfg.model)) {
      broadcastState({ ...base, stage: 'error', messages, imagePaths, screenshots, needSetup: true, error: '还没有配置 AI 模型。' })
      return
    }

    broadcastState({ ...base, stage: 'thinking', messages, imagePaths, screenshots, message: '军师正在思考…' })
    const t0 = Date.now()
    const matchedQuotes = cfg.useQuotes ? matchQuotes(buildTranscript(messages), 8) : []
    const promptOpts = {
      app: cur.app,
      title: cur.title,
      persona: cfg.persona,
      replyCount: cfg.replyCount,
      maxContextMessages: Math.max(cfg.maxContextMessages, Math.min(messages.length, 60)),
      quotes: matchedQuotes.length ? matchedQuotes : undefined,
      withImage: cfg.vision && screenshots.length > 0
    }
    let raw: string
    if (promptOpts.withImage) {
      try {
        raw = await chatComplete(cfg.model, buildPromptMessages(messages, promptOpts), {
          images: screenshots.slice(0, 4)
        })
      } catch {
        raw = await chatComplete(cfg.model, buildPromptMessages(messages, { ...promptOpts, withImage: false }))
      }
    } else {
      raw = await chatComplete(cfg.model, buildPromptMessages(messages, promptOpts))
    }
    const result = parseSuggestResult(raw, Math.max(cfg.replyCount, 3))
    const finalMessages = result.transcript?.length ? result.transcript : messages
    if (!result.replies.length) {
      broadcastState({ ...base, stage: 'error', messages: finalMessages, imagePaths, screenshots, error: '模型返回的内容无法解析为回复建议,请重试。' })
      return
    }
    broadcastState({
      ...base,
      stage: 'done',
      messages: finalMessages,
      imagePaths,
      screenshots,
      quotes: matchedQuotes,
      analysis: result.analysis,
      replies: result.replies,
      elapsedMs: Date.now() - t0
    })
    addHistory({
      time: Date.now(),
      app: cur.app,
      title: cur.title,
      transcript: buildTranscript(finalMessages),
      analysis: result.analysis,
      replies: result.replies
    })
  } catch (e: any) {
    broadcastState({ ...cur, stage: 'error', error: e?.message || String(e) })
  } finally {
    busy = false
  }
}

/** 手动粘贴聊天记录模式:不走截图,直接用粘贴的文本问模型 */
async function runManualSuggest(text: string): Promise<void> {
  if (busy) return
  const rawText = String(text || '').trim()
  if (!rawText) return
  busy = true
  try {
    const cfg = loadConfig()
    const parsed = parsePastedTranscript(rawText)
    const structured = parsed.structured
    const messages = structured ? parsed.messages : []
    showPanel()
    if (!isModelConfigured(cfg.model)) {
      broadcastState({
        stage: 'error',
        manual: true,
        app: '手动粘贴',
        messages,
        needSetup: true,
        error: '还没有配置 AI 模型。点右上角「设置」填好模型接口后即可使用。'
      })
      return
    }
    broadcastState({ stage: 'thinking', manual: true, app: '手动粘贴', messages, message: '军师正在思考…' })
    const t0 = Date.now()
    const matchedQuotes = cfg.useQuotes ? matchQuotes(structured ? buildTranscript(messages) : rawText, 8) : []
    const raw = await chatComplete(
      cfg.model,
      buildPromptMessages(messages, {
        app: '手动粘贴的聊天记录',
        persona: cfg.persona,
        replyCount: cfg.replyCount,
        maxContextMessages: Math.max(cfg.maxContextMessages, 60),
        rawTranscript: structured ? undefined : rawText,
        quotes: matchedQuotes.length ? matchedQuotes : undefined
      })
    )
    const result = parseSuggestResult(raw, Math.max(cfg.replyCount, 3))
    if (!result.replies.length) {
      broadcastState({ stage: 'error', manual: true, app: '手动粘贴', messages, quotes: matchedQuotes, error: '模型返回的内容无法解析为回复建议,请重试。' })
      return
    }
    broadcastState({
      stage: 'done',
      manual: true,
      app: '手动粘贴',
      messages,
      quotes: matchedQuotes,
      analysis: result.analysis,
      replies: result.replies,
      elapsedMs: Date.now() - t0
    })
    addHistory({
      time: Date.now(),
      app: '手动粘贴',
      transcript: structured ? buildTranscript(messages) : rawText,
      analysis: result.analysis,
      replies: result.replies
    })
  } catch (e: any) {
    broadcastState({ stage: 'error', manual: true, app: '手动粘贴', error: e?.message || String(e) })
  } finally {
    busy = false
  }
}

/** 显示面板并切到「手动粘贴聊天记录」输入界面 */
function openPasteMode(): void {
  showPanel()
  if (panelWin && !panelWin.isDestroyed()) panelWin.webContents.send('wingman:open-paste')
}

function importZenModels(): ZenModelOption[] {
  try {
    const p = join(homedir(), '.zen-gitsync', 'config.json')
    if (!existsSync(p)) return []
    const cfg = JSON.parse(readFileSync(p, 'utf8'))
    const models = Array.isArray(cfg?.models) ? cfg.models : []
    return models
      .filter((m: any) => m && m.baseURL && m.model)
      .map((m: any) => ({
        name: String(m.name || m.model),
        baseURL: String(m.baseURL),
        model: String(m.model),
        apiKey: String(m.apiKey || ''),
        isDefault: !!m.isDefault
      }))
  } catch {
    return []
  }
}

function setupIpc(): void {
  ipcMain.handle('wingman:get-config', () => loadConfig())

  ipcMain.handle('wingman:set-config', (_e, cfg: WingmanConfig): SaveConfigResult => {
    const saved = saveConfig(cfg)
    const hotkeyError = registerHotkey(saved.hotkey)
    applyAutoStart(saved.autoStart)
    return { ok: !hotkeyError, hotkeyError: hotkeyError || undefined, config: saved }
  })

  ipcMain.handle('wingman:get-state', () => lastState)
  ipcMain.handle('wingman:capture', () => {
    void runCaptureFlow()
    return true
  })
  ipcMain.handle('wingman:load-more', () => {
    void loadMoreContext()
    return true
  })
  ipcMain.handle('wingman:suggest-text', (_e, text: string) => {
    void runManualSuggest(text)
    return true
  })
  ipcMain.handle('wingman:read-clipboard', () => clipboard.readText())
  ipcMain.handle('wingman:hide-panel', () => {
    panelWin?.hide()
  })
  ipcMain.handle('wingman:open-shot', (_e, filePath: string) => {
    const p = String(filePath || '')
    if (p && existsSync(p)) void shell.openPath(p)
  })
  ipcMain.handle('wingman:open-shot-dir', () => {
    const dir = join(tmpdir(), 'chat-wingman')
    if (existsSync(dir)) void shell.openPath(dir)
  })
  ipcMain.handle('wingman:open-settings', () => {
    createSettingsWindow()
  })
  ipcMain.handle('wingman:copy', (_e, text: string) => {
    clipboard.writeText(String(text ?? ''))
    return true
  })
  ipcMain.handle('wingman:paste', async (_e, text: string) => {
    clipboard.writeText(String(text ?? ''))
    const cfg = loadConfig()
    if (!cfg.autoPaste || !lastHwnd) return { pasted: false }
    panelWin?.hide()
    // 给窗口一点时间把焦点还给聊天窗口
    await new Promise((r) => setTimeout(r, 80))
    const ok = await pasteToWindow(lastHwnd)
    return { pasted: ok }
  })
  ipcMain.handle('wingman:test-model', (_e, model: ModelConfig) => testModel(model))
  ipcMain.handle('wingman:hub-models', (_e, payload: { baseURL: string; apiKey: string }) =>
    fetchHubModels(payload?.baseURL || '', payload?.apiKey || '')
  )
  ipcMain.handle('wingman:get-history', () => loadHistory())
  ipcMain.handle('wingman:clear-history', () => {
    clearHistory()
    return true
  })
  ipcMain.handle('wingman:import-zen-models', () => importZenModels())
  ipcMain.handle('wingman:quit', () => {
    quitting = true
    app.quit()
  })
}

function createTray(): void {
  const icon = iconPath()
  const img = icon ? nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }) : nativeImage.createEmpty()
  tray = new Tray(img)
  tray.setToolTip('聊天军师')
  const refreshMenu = (): void => {
    const cfg = loadConfig()
    tray?.setContextMenu(
      Menu.buildFromTemplate([
        { label: `识别当前聊天 (${cfg.hotkey})`, click: () => void runCaptureFlow() },
        { label: '手动粘贴聊天记录…', click: () => openPasteMode() },
        { label: '设置…', click: () => createSettingsWindow() },
        { type: 'separator' },
        {
          label: '退出聊天军师',
          click: () => {
            quitting = true
            app.quit()
          }
        }
      ])
    )
  }
  refreshMenu()
  tray.on('click', () => void runCaptureFlow())
  tray.on('right-click', () => {
    refreshMenu()
    tray?.popUpContextMenu()
  })
}


const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  migrateLegacyUserData()
  app.on('second-instance', () => {
    createSettingsWindow()
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('cn.flowdash.chatstrategist')
    setupIpc()
    panelWin = createPanelWindow()
    createTray()
    const cfg = loadConfig()
    registerHotkey(cfg.hotkey)
    applyAutoStart(cfg.autoStart)
    if (!isModelConfigured(cfg.model)) {
      createSettingsWindow()
    }
    // 开发用冒烟测试钩子:WINGMAN_SMOKE=1 启动后自动跑一次识别流程
    if (process.env.WINGMAN_SMOKE) {
      const delay = Number(process.env.WINGMAN_SMOKE_DELAY_MS || 3000)
      setTimeout(() => void runCaptureFlow(), delay)
    }
    // 开发用冒烟测试钩子:WINGMAN_SMOKE_PASTE_FILE=文本文件路径 → 打开粘贴界面 → 填入 → 生成回复 → 截图退出
    const pasteFile = process.env.WINGMAN_SMOKE_PASTE_FILE
    if (pasteFile) {
      setTimeout(async () => {
        try {
          const text = readFileSync(pasteFile, 'utf8')
          openPasteMode()
          await new Promise((r) => setTimeout(r, 600))
          await panelWin!.webContents.executeJavaScript(
            `(() => { const ta = document.querySelector('.paste-area'); if (!ta) return false; ta.value = ${JSON.stringify(text)}; ta.dispatchEvent(new Event('input')); return true })()`
          )
          await new Promise((r) => setTimeout(r, 300))
          await panelWin!.webContents.executeJavaScript(
            "(() => { const b = [...document.querySelectorAll('button')].find(x => (x.textContent || '').trim() === '生成回复'); if (b) b.click(); return !!b })()"
          )
          const t0 = Date.now()
          while (Date.now() - t0 < 40000) {
            await new Promise((r) => setTimeout(r, 400))
            if (lastState.stage === 'done' || lastState.stage === 'error') break
          }
          await new Promise((r) => setTimeout(r, 400))
          const shotPath = process.env.WINGMAN_SMOKE_PANEL_SHOT
          if (shotPath) {
            const img = await panelWin!.webContents.capturePage()
            writeFileSync(shotPath, img.toPNG())
          }
        } catch {
          /* ignore */
        }
        quitting = true
        app.quit()
      }, 2500)
    }
    if (process.env.WINGMAN_SMOKE_SETTINGS) {
      setTimeout(() => {
        const w = createSettingsWindow()
        // 开发用:把设置页截图存盘后退出(窗口被遮挡也能截到)
        const shotPath = process.env.WINGMAN_SMOKE_SHOT
        if (shotPath) {
          w.webContents.once('did-finish-load', () => {
            setTimeout(async () => {
              try {
                const img = await w.webContents.capturePage()
                writeFileSync(shotPath, img.toPNG())
              } catch {
                /* ignore */
              }
              quitting = true
              app.quit()
            }, 2500)
          })
        }
      }, 500)
    }
  })

  app.on('window-all-closed', () => {
    // 常驻托盘,不退出
  })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
  })
}
