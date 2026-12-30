import type { WingmanConfig } from './types'

export const DEFAULT_CONFIG: WingmanConfig = {
  model: {
    baseURL: '',
    apiKey: '',
    model: ''
  },
  persona: {
    myIdentity: '',
    otherIdentity: '',
    relation: '',
    style: '',
    taboo: ''
  },
  hotkey: 'Alt+Q',
  replyCount: 5,
  autoPaste: true,
  crop: {
    top: 0,
    bottom: 0,
    left: 0,
    right: 0
  },
  maxContextMessages: 24,
  useQuotes: true,
  vision: true,
  autoStart: false
}

/** 常见聊天软件的进程名 → 中文显示名 */
const APP_NAME_MAP: Record<string, string> = {
  wechat: '微信',
  weixin: '微信',
  wechatappex: '微信',
  wxwork: '企业微信',
  wecom: '企业微信',
  qq: 'QQ',
  qqnt: 'QQ',
  tim: 'TIM',
  dingtalk: '钉钉',
  feishu: '飞书',
  lark: '飞书',
  telegram: 'Telegram',
  discord: 'Discord',
  slack: 'Slack',
  whatsapp: 'WhatsApp',
  msedge: '浏览器',
  chrome: '浏览器',
  firefox: '浏览器',
  arc: '浏览器',
  teams: 'Teams',
  'ms-teams': 'Teams',
  msteams: 'Teams'
}

export function friendlyAppName(processName?: string): string {
  if (!processName) return '聊天窗口'
  const key = processName.toLowerCase().replace(/\.exe$/, '')
  return APP_NAME_MAP[key] || processName
}
