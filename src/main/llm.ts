import type { ChatCompletionMessage } from '../shared/prompt'
import { chatCompletionsUrl } from '../shared/modelEndpoint'
import type { ModelConfig } from '../shared/types'

export async function chatComplete(
  model: ModelConfig,
  messages: ChatCompletionMessage[],
  opts: { temperature?: number; timeoutMs?: number } = {}
): Promise<string> {
  const url = chatCompletionsUrl(model.baseURL)
  if (!url) throw new Error('还没有填写模型接口地址(baseURL),请先到设置里配置')
  if (!model.model?.trim()) throw new Error('还没有填写模型名,请先到设置里配置')

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (model.apiKey?.trim()) headers.Authorization = `Bearer ${model.apiKey.trim()}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90000)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: model.model.trim(),
        messages,
        temperature: opts.temperature ?? 0.9,
        stream: false
      })
    })
    const text = await res.text()
    if (!res.ok) {
      throw new Error(`模型接口返回 ${res.status}: ${text.slice(0, 300)}`)
    }
    let data: any
    try {
      data = JSON.parse(text)
    } catch {
      throw new Error('模型接口返回的不是 JSON: ' + text.slice(0, 120))
    }
    const content = data?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) throw new Error('模型没有返回内容')
    return content
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('模型响应超时,请检查网络或换个模型')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

export async function testModel(
  model: ModelConfig
): Promise<{ ok: boolean; ms: number; reply?: string; error?: string }> {
  const t0 = Date.now()
  try {
    const reply = await chatComplete(model, [{ role: 'user', content: '只回复两个字:ok' }], {
      temperature: 0,
      timeoutMs: 20000
    })
    return { ok: true, ms: Date.now() - t0, reply: reply.trim().slice(0, 60) }
  } catch (e: any) {
    return { ok: false, ms: Date.now() - t0, error: e?.message || String(e) }
  }
}
