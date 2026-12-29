import type { ChatMessage, PersonaConfig, Quote, SuggestResult, Suggestion } from './types'
import { buildTranscript, tailMessages } from './chatParser'

export interface PromptOptions {
  app?: string
  title?: string
  persona: PersonaConfig
  replyCount: number
  maxContextMessages?: number
  /** 手动粘贴的原始聊天记录(不走 messages → transcript 的拼接) */
  rawTranscript?: string
  /** 匹配到的「北疯小同学」语录,优先参考 */
  quotes?: Quote[]
  /** 本轮同时把聊天截图直接发给了模型(视觉理解):让模型以截图为准判断谁是谁 */
  withImage?: boolean
}

export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

const SYSTEM_PROMPT = `你是一位顶级的聊天军师,专门帮用户"看起来特别会聊天"。
用户会给你一段聊天记录:可能是从聊天窗口 OCR 识别出来的(可能有错字、界面杂讯、说话人判断不准),也可能是用户直接从聊天软件复制粘贴的原文(可能带昵称、时间)。请自行分辨谁是谁,理解对方意图。
你的任务:站在"我"的角度,给出可以直接发送的回复建议。

要求:
1. 回复要像真人在微信/QQ 里打字:口语、自然、简短(一般 5~30 字),不要书面语,不要"首先其次",不要用 emoji 堆砌,不要暴露 AI 痕迹。
2. 每条回复风格不同(例如:高情商、幽默、真诚、暧昧/推进关系、简洁),贴合当前上下文和对方的情绪。
3. 如果对方在提问/邀约/试探,回复要接得住话,并顺势推进对话。
4. 如果用户消息里给了【北疯小同学语录参考】,要优先参考这些语录——可以直接引用原句,也可以改几个字化用他的措辞、思路和语气用在当前语境里;至少要有 1~2 条回复明显带这些语录的影子,并在该条回复的 quote 字段写上用的是哪条语录原文。
5. 先给一句不超过 30 字的局势分析(对方意图 + 建议方向)。
6. 严格输出 JSON,不要 markdown 代码块以外的任何内容:
{"analysis":"...","replies":[{"style":"高情商","text":"...","quote":""}]}`

export function buildPromptMessages(messages: ChatMessage[], opts: PromptOptions): ChatCompletionMessage[] {
  const rawTranscript = (opts.rawTranscript || '').trim().slice(-6000)
  const max = opts.maxContextMessages ?? 24
  const recent = tailMessages(messages, max)
  const transcript = rawTranscript || buildTranscript(recent)

  const parts: string[] = []
  parts.push(`【聊天软件】${opts.app || '未知'}`)
  if (opts.title) parts.push(`【窗口标题】${opts.title}`)
  parts.push(
    rawTranscript
      ? '【聊天记录】(用户从聊天软件复制的原文,可能带昵称、时间等,请自行分辨谁是谁)'
      : '【聊天记录】(左=对方,右=我;OCR 可能有误差)'
  )
  parts.push(transcript || '(空)')

  if (opts.withImage) {
    parts.push('')
    parts.push(
      '【截图说明】本轮附带了聊天窗口截图,请以截图为准判断每条消息是谁说的:截图中靠右(通常是绿色/彩色)的气泡是「我」发的,靠左(通常是白色/灰色)的气泡是「对方」发的。上面 OCR 识别出的对话文字仅供参考,OCR 可能把左右判反、漏字或把界面元素(时间、按钮、输入框提示)也认进来。'
    )
  }

  const p = opts.persona
  const personaLines: string[] = []
  if (p.myIdentity) personaLines.push(`- 我是谁: ${p.myIdentity}`)
  if (p.otherIdentity) personaLines.push(`- 对方是谁: ${p.otherIdentity}`)
  if (p.relation) personaLines.push(`- 关系/场景: ${p.relation}`)
  if (p.style) personaLines.push(`- 风格偏好: ${p.style}`)
  if (p.taboo) personaLines.push(`- 禁忌: ${p.taboo}`)
  if (personaLines.length) {
    parts.push('')
    parts.push('【人设信息】(用户固定设定,优先遵守)')
    parts.push(...personaLines)
  } else {
    parts.push('')
    parts.push('【人设信息】用户没有预设人设,请根据聊天记录自行判断双方的身份、关系和当前氛围,再决定合适的语气。')
  }

  if (opts.quotes?.length) {
    parts.push('')
    parts.push(
      '【北疯小同学语录参考】(特别要求:下面的语录要优先参考使用 —— 可以直接引用原句,也可以稍作改动化用它的措辞、思路或语气,贴合当前语境即可;请让至少 1~2 条回复明显带有语录味,并在该条回复的 quote 字段里写上用的是哪条语录原文)'
    )
    for (const q of opts.quotes) {
      parts.push(`- [${q.kind}] ${q.text}${q.scene ? ` (场景: ${q.scene})` : ''}`)
    }
  }

  const n = Math.max(1, Math.min(6, opts.replyCount || 5))
  parts.push('')
  if (opts.withImage) {
    parts.push(
      `请给出 ${n} 条回复建议,严格按 JSON 输出:{"analysis":"...","replies":[{"style":"...","text":"...","quote":"..."}],"transcript":[{"side":"them","text":"..."},{"side":"me","text":"..."}]}`
    )
    parts.push(
      '(transcript 是按截图里从上到下的顺序整理出的真实对话,忽略时间、按钮、输入框提示等界面元素;side 只能取 "me" 或 "them"——你从截图里判断谁说的。quote 写这条回复化用/引用的语录原文,没用就留空字符串)'
    )
  } else {
    parts.push(
      `请给出 ${n} 条回复建议,严格按 JSON 输出:{"analysis":"...","replies":[{"style":"...","text":"...","quote":"..."}]}`
    )
    parts.push('(quote 写这条回复化用/引用的语录原文,没用就留空字符串)')
  }

  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: parts.join('\n') }
  ]
}

/**
 * 从 LLM 返回文本中解析出 { analysis, replies }。
 * 容忍:markdown 代码块、前后废话、replies 为字符串数组。
 */
export function parseSuggestResult(raw: string, maxReplies = 5): SuggestResult {
  const text = (raw || '').trim()
  const tryParse = (s: string): any => {
    try {
      return JSON.parse(s)
    } catch {
      try {
        // 去掉尾逗号
        return JSON.parse(s.replace(/,\s*([}\]])/g, '$1'))
      } catch {
        return null
      }
    }
  }

  let obj: any = null
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) obj = tryParse(fence[1].trim())
  if (!obj) {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start >= 0 && end > start) obj = tryParse(text.slice(start, end + 1))
  }
  if (!obj) obj = tryParse(text)

  if (obj && typeof obj === 'object') {
    const analysis = typeof obj.analysis === 'string' ? obj.analysis.trim() : ''
    const arr = Array.isArray(obj.replies)
      ? obj.replies
      : Array.isArray(obj.suggestions)
        ? obj.suggestions
        : []
    const replies: Suggestion[] = []
    for (const r of arr) {
      if (typeof r === 'string' && r.trim()) {
        replies.push({ style: '回复', text: r.trim() })
      } else if (r && typeof r === 'object' && typeof r.text === 'string' && r.text.trim()) {
        const quote = typeof r.quote === 'string' && r.quote.trim() ? r.quote.trim() : undefined
        replies.push({
          style: String(r.style || r.tone || r.label || '回复').trim(),
          text: r.text.trim(),
          ...(quote ? { quote } : {})
        })
      }
      if (replies.length >= maxReplies) break
    }
    // 截图直传时,模型会顺带返回它从截图里整理的对话(带正确的 me/them 归属)
    let transcript: ChatMessage[] | undefined
    if (Array.isArray(obj.transcript)) {
      const list: ChatMessage[] = []
      for (const m of obj.transcript) {
        if (!m || typeof m.text !== 'string' || !m.text.trim()) continue
        const s = String(m.side || '').toLowerCase()
        list.push({ side: s === 'me' || s === '我' ? 'me' : 'them', text: m.text.trim() })
      }
      if (list.length) transcript = list
    }
    if (replies.length) return { analysis, replies, transcript }
  }

  // 兜底:把每行当成一条回复
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s\-*•\d.、)）"“]+/, '').replace(/["”]+$/, '').trim())
    .filter((l) => l.length > 0)
  const replies = lines.slice(0, maxReplies).map((t) => ({ style: '回复', text: t }))
  return { analysis: '', replies }
}
