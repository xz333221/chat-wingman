import type { ModelConfig } from './types'

/** 把用户填的 baseURL 归一化成 chat/completions 端点 */
export function chatCompletionsUrl(baseURL: string): string {
  const base = (baseURL || '').trim().replace(/\/+$/, '')
  if (!base) return ''
  if (base.endsWith('/chat/completions')) return base
  return `${base}/chat/completions`
}

export function isModelConfigured(m: ModelConfig | undefined): boolean {
  return !!(m && m.baseURL?.trim() && m.model?.trim())
}

/** 常见供应商域名 → 显示名(模型中心 /v1/providers 只给 endpoint,这里翻译成人话) */
const PROVIDER_LABELS: Record<string, string> = {
  'ark.cn-beijing.volces.com': '火山方舟',
  'ark.cn-shanghai.volces.com': '火山方舟',
  'apihub.agnes-ai.com': 'Agnes Hub',
  'api.agnes-ai.cn': 'Agnes',
  'api.minimaxi.com': 'MiniMax',
  'api.minimax.chat': 'MiniMax',
  'amr-link.open-design.ai': 'Open Design',
  'qianfan.baidubce.com': '百度千帆',
  'api.deepseek.com': 'DeepSeek',
  'api.openai.com': 'OpenAI',
  'dashscope.aliyuncs.com': '阿里通义',
  'open.bigmodel.cn': '智谱',
  'api.moonshot.cn': 'Kimi',
  'api.siliconflow.cn': '硅基流动'
}

/** 把 endpoint(https://xxx/v1)翻译成供应商显示名 */
export function providerLabelFromEndpoint(endpoint: string): string {
  const raw = (endpoint || '').trim()
  if (!raw) return ''
  try {
    const u = new URL(raw)
    const host = u.hostname.toLowerCase()
    if (PROVIDER_LABELS[host]) return PROVIDER_LABELS[host]
    if (host === '127.0.0.1' || host === 'localhost' || host === '::1') {
      return u.port ? `本机:${u.port}` : '本机'
    }
    // 没收录的:去掉 api. 前缀,留主域名
    return host.replace(/^api\./, '')
  } catch {
    return raw
  }
}
