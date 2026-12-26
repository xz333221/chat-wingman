import type { ChatMessage, ChatSide, OcrLine } from './types'

/** 中文字符、中文标点、全角符号 */
const CJK = '\u3000-\u303f\u4e00-\u9fff\uff00-\uffef'
const CJK_BETWEEN_RE = new RegExp(`([${CJK}]) +(?=[${CJK}])`, 'g')

/**
 * Windows OCR 会把中文逐字加空格("那 寄 了"),这里把中文字符之间的空格去掉。
 * 英文单词之间的空格保留。
 */
export function normalizeOcrText(raw: string): string {
  if (!raw) return ''
  let s = raw.replace(/\u00a0/g, ' ').trim()
  // 反复替换,处理 "你 好 吗" 这种连续多段
  let prev = ''
  while (prev !== s) {
    prev = s
    s = s.replace(CJK_BETWEEN_RE, '$1')
  }
  return s.replace(/ {2,}/g, ' ').trim()
}

interface WorkingLine extends OcrLine {
  side: ChatSide
  lastBottom: number
}

/**
 * 把 OCR 行还原成聊天消息:
 *  - 按纵向位置排序
 *  - 气泡中心在窗口右半(>= 58%) → 我发的;否则 → 对方发的
 *  - 同一侧、纵向紧挨着的多行合并成一条消息(气泡内换行)
 */
export function parseChatFromLines(lines: OcrLine[], imageWidth: number): ChatMessage[] {
  if (!lines?.length || imageWidth <= 0) return []

  const cleaned = lines
    .map((l) => ({ ...l, text: normalizeOcrText(l.text) }))
    .filter((l) => l.text.length > 0)
    .sort((a, b) => a.y - b.y || a.x - b.x)

  const merged: WorkingLine[] = []
  for (const l of cleaned) {
    const centerRatio = (l.x + l.w / 2) / imageWidth
    const side: ChatSide = centerRatio >= 0.58 ? 'me' : 'them'
    const prev = merged[merged.length - 1]
    const gap = prev ? l.y - prev.lastBottom : Infinity
    if (prev && prev.side === side && gap < Math.max(4, l.h * 0.45)) {
      prev.text = joinWrapped(prev.text, l.text)
      prev.lastBottom = Math.max(prev.lastBottom, l.y + l.h)
      prev.w = Math.max(prev.w, l.x + l.w - prev.x)
    } else {
      merged.push({ ...l, side, lastBottom: l.y + l.h })
    }
  }

  return merged.map((m) => ({ side: m.side, text: m.text }))
}

function joinWrapped(a: string, b: string): string {
  if (!a) return b
  const last = a[a.length - 1]
  const first = b[0]
  // 中英文/中中文直接拼,英文之间加空格
  if (new RegExp(`[${CJK}]`).test(last) || new RegExp(`[${CJK}]`).test(first)) return a + b
  return a + ' ' + b
}

/** 转成给 LLM 看的对话文本 */
export function buildTranscript(messages: ChatMessage[]): string {
  return messages.map((m) => `${m.side === 'me' ? '我' : '对方'}: ${m.text}`).join('\n')
}

/** 只保留最近 N 条(防止长聊天撑爆上下文) */
export function tailMessages(messages: ChatMessage[], max: number): ChatMessage[] {
  if (max <= 0 || messages.length <= max) return messages
  return messages.slice(messages.length - max)
}
