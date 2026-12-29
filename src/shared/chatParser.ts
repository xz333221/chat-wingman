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

/** 在一组边缘坐标里找"对齐列":按宽度的 3% 分桶,取条数最多(≥2 条)的桶的中位数 */
function findEdgeColumn(values: number[], lo: number, hi: number, imageWidth: number): number | null {
  const bucket = Math.max(4, imageWidth * 0.03)
  const map = new Map<number, number[]>()
  for (const v of values) {
    if (v < lo || v > hi) continue
    const k = Math.round(v / bucket)
    const arr = map.get(k)
    if (arr) arr.push(v)
    else map.set(k, [v])
  }
  let best: number[] | null = null
  for (const arr of map.values()) if (!best || arr.length > best.length) best = arr
  if (!best || best.length < 2) return null
  const sorted = [...best].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

/**
 * 判断每行是「我」还是「对方」发的。
 *  - 「我」的气泡是右对齐的 → 右边缘会聚成一列(meCol)
 *  - 「对方」的气泡是左对齐的 → 左边缘会聚成一列(themCol)
 *  - 优先看边缘贴齐哪一列(长气泡的中心点会偏左,只看中心会判反)
 *  - 两边都没贴齐时,才退回"中心点在右半 → 我"的老规则
 */
export function classifySides(lines: OcrLine[], imageWidth: number): ChatSide[] {
  const rightEdges = lines.map((l) => l.x + l.w)
  const leftEdges = lines.map((l) => l.x)
  const meCol = findEdgeColumn(rightEdges, imageWidth * 0.5, imageWidth, imageWidth)
  const themCol = findEdgeColumn(leftEdges, 0, imageWidth * 0.6, imageWidth)
  const tol = imageWidth * 0.08
  return lines.map((l) => {
    const dMe = meCol === null ? Infinity : Math.abs(l.x + l.w - meCol)
    const dThem = themCol === null ? Infinity : Math.abs(l.x - themCol)
    // 两边都贴齐(几乎占满整行的长气泡)时,按对方处理:对方的超长气泡更常见
    if (dThem <= tol && dThem <= dMe) return 'them'
    if (dMe <= tol) return 'me'
    const centerRatio = (l.x + l.w / 2) / imageWidth
    return centerRatio >= 0.58 ? 'me' : 'them'
  })
}

/**
 * 把 OCR 行还原成聊天消息:
 *  - 按纵向位置排序
 *  - 按左/右对齐列判断说话人(见 classifySides)
 *  - 同一侧、纵向紧挨着的多行合并成一条消息(气泡内换行)
 */
export function parseChatFromLines(lines: OcrLine[], imageWidth: number): ChatMessage[] {
  if (!lines?.length || imageWidth <= 0) return []

  const cleaned = lines
    .map((l) => ({ ...l, text: normalizeOcrText(l.text) }))
    .filter((l) => l.text.length > 0)
    .sort((a, b) => a.y - b.y || a.x - b.x)

  const sides = classifySides(cleaned, imageWidth)
  const merged: WorkingLine[] = []
  for (let i = 0; i < cleaned.length; i++) {
    const l = cleaned[i]
    const side: ChatSide = sides[i]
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

/** 比较用:去掉空格和标点,转小写 */
function normForMatch(s: string): string {
  return (s || '').replace(/[\s\u3000，。！？、,.!?~…—\-"'“”‘’()（）[\]【】:：;；]/g, '').toLowerCase()
}

/** 两条消息文本的相似度(0~1):归一化后按最长公共子序列比例算,容忍 OCR 错字 */
export function textSimilarity(a: string, b: string): number {
  const x = normForMatch(a)
  const y = normForMatch(b)
  if (!x || !y) return 0
  if (x === y) return 1
  if (x.includes(y) || y.includes(x)) return Math.min(x.length, y.length) / Math.max(x.length, y.length)
  const n = x.length
  const m = y.length
  let prev = new Array<number>(m + 1).fill(0)
  let cur = new Array<number>(m + 1).fill(0)
  for (let i = 1; i <= n; i++) {
    cur[0] = 0
    for (let j = 1; j <= m; j++) {
      cur[j] = x[i - 1] === y[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1])
    }
    const tmp = prev
    prev = cur
    cur = tmp
  }
  return prev[m] / Math.max(n, m)
}

function isSameMessage(a: string, b: string): boolean {
  return textSimilarity(a, b) >= 0.75
}

/**
 * 滚动截屏后,把"更早的一批"(batch)合并到已有消息(existing)前面。
 *
 * 两张截图的重叠区在 batch 的尾部 / existing 的头部,但 OCR 可能在某些截图里漏掉一行、或相邻两条顺序颠倒,
 * 所以用 LCS(允许两边各跳过错行)在 batch 与 existing 之间找匹配对数最多的对齐;
 * 对齐起点(i, j)就是 batch 里重叠开始的位置,结果 = batch[0..i) + existing。
 * j 只允许落在 existing 开头最多 6 条以内(界面噪声如"小明"之类的侧栏文字)。
 */
export function mergeMessageBatches(existing: ChatMessage[], batch: ChatMessage[]): ChatMessage[] {
  if (!batch.length) return existing
  if (!existing.length) return batch
  const n = batch.length
  const m = existing.length
  const W = m + 1
  const dp: Uint16Array[] = []
  for (let i = 0; i <= n; i++) dp.push(new Uint16Array(W))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (isSameMessage(batch[i].text, existing[j].text)) dp[i][j] = 1 + dp[i + 1][j + 1]
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const jMax = Math.min(6, m - 1)
  let best: { i: number; j: number; count: number } | null = null
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= jMax; j++) {
      if (!isSameMessage(batch[i].text, existing[j].text)) continue
      const count = dp[i][j]
      if (count < 2) continue
      if (!best || count > best.count || (count === best.count && (j < best.j || (j === best.j && i < best.i)))) {
        best = { i, j, count }
      }
    }
  }
  if (best) return [...batch.slice(0, best.i), ...existing]
  // 很短的列表:重叠 1 条也算
  for (let j = 0; j <= jMax; j++) {
    if (isSameMessage(batch[n - 1].text, existing[j].text)) return [...batch.slice(0, n - 1), ...existing]
  }
  // 没找到重叠(可能滚过头了) → 直接拼在前面
  return [...batch, ...existing]
}

/**
 * 解析手动粘贴的聊天记录。
 * 支持两种写法:
 *  - 结构化:「对方: xxx」「我: xxx」一行一条(多行续写会接到上一条后面)
 *  - 原文:从微信/QQ 直接复制的文本(带昵称、时间等) → structured=false,原样交给模型理解
 */
export function parsePastedTranscript(text: string): { structured: boolean; messages: ChatMessage[] } {
  const lines = (text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
  const out: ChatMessage[] = []
  let prefixed = 0
  for (const line of lines) {
    const me = line.match(/^(?:我|me)\s*[:：]\s*(.*)$/i)
    const them = line.match(/^(?:对方|他|她|them|other)\s*[:：]\s*(.*)$/i)
    if (me && me[1].trim()) {
      out.push({ side: 'me', text: me[1].trim() })
      prefixed++
      continue
    }
    if (them && them[1].trim()) {
      out.push({ side: 'them', text: them[1].trim() })
      prefixed++
      continue
    }
    if (out.length) out[out.length - 1].text += '\n' + line
    else out.push({ side: 'them', text: line })
  }
  return { structured: prefixed > 0, messages: out }
}

/** 去掉连续重复的相同消息(合并兜底) */
export function dedupeConsecutive(messages: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = []
  for (const m of messages) {
    const prev = out[out.length - 1]
    if (prev && normForMatch(prev.text) === normForMatch(m.text) && prev.side === m.side) continue
    out.push(m)
  }
  return out
}
