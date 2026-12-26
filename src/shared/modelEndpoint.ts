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
