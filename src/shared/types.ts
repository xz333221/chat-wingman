/** 主进程 / 预加载 / 渲染进程共用类型 */

export interface OcrLine {
  text: string
  x: number
  y: number
  w: number
  h: number
}

export interface CapturedWindow {
  title: string
  process: string
  pid: number
  hwnd: string
  rect: { left: number; top: number; width: number; height: number }
}

export interface CaptureResult {
  ok: boolean
  error?: string
  window?: CapturedWindow
  image?: { path: string; width: number; height: number }
  lines?: OcrLine[]
  totalMs?: number
}

export type ChatSide = 'me' | 'them'

export interface ChatMessage {
  side: ChatSide
  text: string
}

export interface Suggestion {
  style: string
  text: string
  /** 这条回复化用/引用的北疯语录原文(模型填写) */
  quote?: string
}

export interface SuggestResult {
  analysis: string
  replies: Suggestion[]
  /** 截图直传时模型从截图里整理的对话(归属更准) */
  transcript?: ChatMessage[]
}

export interface PersonaConfig {
  /** 我是谁(年龄/职业/性格) */
  myIdentity: string
  /** 对方是谁 */
  otherIdentity: string
  /** 关系 / 场景 */
  relation: string
  /** 想要的回复风格 */
  style: string
  /** 禁忌:不要这样说 */
  taboo: string
}

export interface ModelConfig {
  baseURL: string
  apiKey: string
  model: string
}

export interface CropConfig {
  top: number
  bottom: number
  left: number
  right: number
}

export interface WingmanConfig {
  model: ModelConfig
  persona: PersonaConfig
  hotkey: string
  replyCount: number
  autoPaste: boolean
  crop: CropConfig
  maxContextMessages: number
  /** 回复时优先参考「北疯小同学」语录 */
  useQuotes: boolean
  /** 截屏直传多模态模型(推荐):模型自己看截图判断谁是谁;不支持图片的模型自动退回本地 OCR 文本 */
  vision: boolean
  /** 开机自动启动(写入 Windows 启动文件夹快捷方式) */
  autoStart: boolean
}

/** 北疯小同学语录 */
export interface Quote {
  kind: string
  text: string
  scene?: string
}

export type PanelStage = 'idle' | 'capturing' | 'thinking' | 'done' | 'error'

export interface PanelState {
  stage: PanelStage
  message?: string
  error?: string
  needSetup?: boolean
  app?: string
  title?: string
  messages?: ChatMessage[]
  analysis?: string
  replies?: Suggestion[]
  elapsedMs?: number
  /** 识别用的截图文件路径(临时目录),与 screenshots 一一对应 */
  imagePaths?: string[]
  /** 识别用的截图(data URL,面板内预览用) */
  screenshots?: string[]
  /** 来自「手动粘贴聊天记录」模式(没有截图、不能加载更多上下文) */
  manual?: boolean
  /** 本轮匹配到、交给模型参考的北疯语录 */
  quotes?: Quote[]
}

export interface HistoryItem {
  time: number
  app?: string
  title?: string
  transcript: string
  analysis?: string
  replies: Suggestion[]
}

export interface ZenModelOption {
  name: string
  baseURL: string
  model: string
  apiKey: string
  isDefault?: boolean
}

/** AI 模型中心(/v1/models)返回的模型项 */
export interface HubModel {
  id: string
  display_name: string
  owned_by: string
  last_ok: boolean | null
  last_latency_ms: number | null
  /** 供应商显示名(由 /v1/providers 的 endpoint 翻译而来,如 火山方舟 / MiniMax) */
  provider?: string
  /** 供应商原始 endpoint(鼠标悬停可看) */
  endpoint?: string
}

export interface SaveConfigResult {
  ok: boolean
  hotkeyError?: string
  config: WingmanConfig
}
