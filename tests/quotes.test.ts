import { describe, expect, it } from 'vitest'
import { matchQuotes, QUOTES } from '../src/shared/quotes'

describe('北疯小同学语录匹配', () => {
  it('语录库非空且字段完整', () => {
    expect(QUOTES.length).toBeGreaterThan(20)
    for (const q of QUOTES) {
      expect(typeof q.text).toBe('string')
      expect(q.text.length).toBeGreaterThan(3)
      expect(['情话', '回怼', '哲理', '幽默', '接话']).toContain(q.kind)
    }
  })

  it('空输入返回空', () => {
    expect(matchQuotes('')).toEqual([])
    expect(matchQuotes('   ')).toEqual([])
  })

  it('聊到人生/累 → 命中哲理类', () => {
    const res = matchQuotes('对方: 我最近好累啊 感觉活着没什么意义 你觉得呢', 6)
    expect(res.length).toBeGreaterThan(0)
    expect(res.some((q) => q.kind === '哲理')).toBe(true)
    expect(res.length).toBeLessThanOrEqual(6)
  })

  it('聊到有钱/欣赏 → 命中情话类', () => {
    const res = matchQuotes('对方: 我喜欢你 你真好看 我们约会吧', 6)
    expect(res.some((q) => q.kind === '情话')).toBe(true)
  })

  it('没有任何相关命中时,兜底给几条万金油语录', () => {
    const res = matchQuotes('啊啊啊啊', 6)
    expect(res.length).toBeGreaterThan(0)
    expect(res.length).toBeLessThanOrEqual(6)
  })

  it('打招呼/自我介绍场景也能匹配到接话类语录', () => {
    const res = matchQuotes('对方: 你好\n我: 你好呀 我是一名程序员\n对方: 你好', 8)
    expect(res.some((q) => q.kind === '接话')).toBe(true)
  })

  it('每类最多 3 条', () => {
    const res = matchQuotes('对方: 我喜欢你 我喜欢你 我喜欢你 你真好看', 20)
    const count = res.filter((q) => q.kind === '情话').length
    expect(count).toBeLessThanOrEqual(3)
  })
})
