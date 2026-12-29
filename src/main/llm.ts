import { net } from 'electron'
import type { ChatCompletionMessage } from '../shared/prompt'
import { chatCompletionsUrl, providerLabelFromEndpoint } from '../shared/modelEndpoint'
import type { HubModel, ModelConfig } from '../shared/types'

/**
 * 用 Electron 的 net.fetch(Chromium 网络栈,走系统证书库)而不是 Node 的全局 fetch:
 * 部分站点(如 ai.flowdash.cn)只下发了叶子证书,Node 的 fetch 会报 unable to get local issuer certificate,
 * net.fetch 则会像浏览器一样正常补全证书链。
 */
export async function chatComplete(
  model: ModelConfig,
  messages: ChatCompletionMessage[],
  opts: { temperature?: number; timeoutMs?: number; images?: string[] } = {}
): Promise<string> {
  const url = chatCompletionsUrl(model.baseURL)
  if (!url) throw new Error('还没有填写模型接口地址(baseURL),请先到设置里配置')
  if (!model.model?.trim()) throw new Error('还没有填写模型名,请先到设置里配置')

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (model.apiKey?.trim()) headers.Authorization = `Bearer ${model.apiKey.trim()}`

  // 有图片时:把最后一条 user 消息改成多模态内容(文本 + image_url)
  const imgs = (opts.images || []).filter(Boolean)
  const payloadMessages = messages.map((m, i) => {
    if (i === messages.length - 1 && imgs.length && m.role === 'user') {
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.content },
          ...imgs.map((url) => ({ type: 'image_url', image_url: { url } }))
        ]
      }
    }
    return m
  })

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90000)
  try {
    const res = await net.fetch(url, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: model.model.trim(),
        messages: payloadMessages,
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

/** 从 AI 模型中心(OpenAI 兼容 /models + /providers)拉取可用模型列表,并带上供应商显示名 */
export async function fetchHubModels(
  baseURL: string,
  apiKey: string
): Promise<{ ok: boolean; models?: HubModel[]; error?: string }> {
  const base = (baseURL || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
  if (!base) return { ok: false, error: '请先填写模型中心地址' }
  if (!apiKey?.trim()) return { ok: false, error: '请先填写模型中心密钥(ak_...)' }
  const headers = { Authorization: `Bearer ${apiKey.trim()}` }
  try {
    const [mRes, pRes] = await Promise.all([
      net.fetch(`${base}/models`, { method: 'GET', headers }),
      net.fetch(`${base}/providers`, { method: 'GET', headers }).catch(() => null)
    ])
    const text = await mRes.text()
    if (!mRes.ok) return { ok: false, error: `拉取失败 ${mRes.status}: ${text.slice(0, 200)}` }
    const data = JSON.parse(text)
    const arr = Array.isArray(data?.data) ? data.data : []

    // /v1/providers 只给 endpoint,翻译成供应商显示名后按模型 id 归组
    const provByModel = new Map<string, { labels: string[]; endpoints: string[] }>()
    if (pRes && pRes.ok) {
      try {
        const pd: any = await pRes.json()
        for (const p of Array.isArray(pd?.data) ? pd.data : []) {
          const endpoint = String(p?.endpoint || '')
          const label = providerLabelFromEndpoint(endpoint) || String(p?.plan_names?.[0] || '')
          for (const mid of Array.isArray(p?.models) ? p.models : []) {
            const entry = provByModel.get(mid) || { labels: [], endpoints: [] }
            if (label && !entry.labels.includes(label)) entry.labels.push(label)
            if (endpoint && !entry.endpoints.includes(endpoint)) entry.endpoints.push(endpoint)
            provByModel.set(mid, entry)
          }
        }
      } catch {
        /* providers 拿不到就只显示模型名 */
      }
    }

    const seen = new Set<string>()
    const models: HubModel[] = []
    for (const m of arr) {
      if (!m || typeof m.id !== 'string' || seen.has(m.id)) continue
      seen.add(m.id)
      const pv = provByModel.get(m.id)
      models.push({
        id: m.id,
        display_name: m.display_name || m.name || m.id,
        owned_by: m.owned_by || '',
        last_ok: typeof m.last_ok === 'boolean' ? m.last_ok : null,
        last_latency_ms: typeof m.last_latency_ms === 'number' ? m.last_latency_ms : null,
        provider: pv?.labels.length
          ? pv.labels.join(' / ')
          : m.owned_by && m.owned_by !== 'ai-model-hub'
            ? String(m.owned_by)
            : '',
        endpoint: pv?.endpoints[0] || ''
      })
    }
    return { ok: true, models }
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) }
  }
}
