import rawQuotes from './quotes.json'
import type { Quote } from './types'

/** 北疯小同学语录库(构建时打进包里,来源见 docs/QUOTES.md) */
export const QUOTES: Quote[] = rawQuotes as Quote[]

const CJK_RE = /[\u4e00-\u9fff]/

/** 中文二元字组集合(只取连续汉字的相邻两字) */
function bigramSet(s: string): Set<string> {
  const t = (s || '').toLowerCase()
  const out = new Set<string>()
  let prev = ''
  for (const ch of t) {
    if (!CJK_RE.test(ch)) {
      prev = ''
      continue
    }
    if (prev) out.add(prev + ch)
    prev = ch
  }
  return out
}

/** 对话里的关键词 → 语录类型的加权 */
const KIND_KEYWORDS: Record<string, string[]> = {
  情话: ['喜欢', '爱你', '想你', '漂亮', '好看', '心动', '表白', '约会', '可爱', '女神', '想念', '在一起', '追你', '对象', '恋爱', '结婚', '约你', '照片', '颜值', '自拍', '美女'],
  回怼: ['笨', '傻', '滚', '凭什么', '不服', '怼', '吵架', '讨厌', '烦', '闭嘴', '生气', '讽刺', '阴阳', '挑刺', '怼你', '活该', '骗子', '渣', '不要脸'],
  哲理: ['为什么', '人生', '意义', '累', '迷茫', '难过', '压力', '选择', '活着', '命运', '失败', '努力', '焦虑', '怎么办', '想不通', '不开心', '工作'],
  幽默: ['哈哈', '笑死', '搞笑', '逗', '玩笑', '离谱', '无聊', '整活', '开心', '有趣', '段子', '梗', '干嘛', '睡了吗', '在干嘛'],
  接话: [
    '谢谢', '厉害', '佩服', '优秀', '真的假的', '你觉得', '恭喜', '加油', '真棒', '夸', '像你',
    '有空', '约', '周末', '请你', '出来', '你好', '在吗', '介绍', '做什么的', '程序员', '在哪', '哪里',
    '城市', '多大', '几岁', '名字', '哪的人'
  ]
}

/**
 * 根据聊天内容挑出最匹配的几条北疯小同学语录。
 * 打分:语录(文本+场景)的中文二元字组与聊天内容的重合度 + 语境关键词对应的类型加权。
 * 一条都没匹配到时,兜底给几条"万金油"(接话/幽默/哲理)让模型改一改再用。
 */
export function matchQuotes(transcript: string, limit = 8): Quote[] {
  const text = (transcript || '').trim()
  if (!text) return []
  const transGrams = bigramSet(text)

  const kindBoost = new Map<string, number>()
  for (const [kind, kws] of Object.entries(KIND_KEYWORDS)) {
    let hit = 0
    for (const kw of kws) if (text.includes(kw)) hit++
    if (hit > 0) kindBoost.set(kind, Math.min(hit, 3))
  }

  const scored = QUOTES.map((q) => {
    const qGrams = bigramSet(q.text + ' ' + (q.scene || ''))
    let hits = 0
    for (const g of qGrams) if (transGrams.has(g)) hits++
    const overlap = qGrams.size ? hits / Math.sqrt(qGrams.size) : 0
    const boost = (kindBoost.get(q.kind) || 0) * 0.8
    return { q, score: overlap + boost + hits * 0.08 }
  })
    .filter((x) => x.score >= 0.5)

  scored.sort((a, b) => b.score - a.score)

  const out: Quote[] = []
  const perKind = new Map<string, number>()
  for (const { q } of scored) {
    const n = perKind.get(q.kind) || 0
    if (n >= 3) continue
    out.push(q)
    perKind.set(q.kind, n + 1)
    if (out.length >= limit) break
  }

  if (!out.length) {
    // 没有直接相关:挑几条万金油(接话/幽默/哲理),让模型看着改改用
    const pool = QUOTES.filter((q) => q.kind === '接话' || q.kind === '幽默' || q.kind === '哲理')
    const step = Math.max(1, Math.floor(pool.length / limit))
    for (let i = 0; i < pool.length && out.length < limit; i += step) out.push(pool[i])
  }
  return out
}
