import { describe, expect, it } from 'vitest'
import {
  buildTranscript,
  dedupeConsecutive,
  mergeMessageBatches,
  normalizeOcrText,
  parseChatFromLines,
  parsePastedTranscript,
  tailMessages
} from '../src/shared/chatParser'
import type { ChatMessage, OcrLine } from '../src/shared/types'

describe('normalizeOcrText', () => {
  it('去掉中文字符之间的 OCR 空格', () => {
    expect(normalizeOcrText('那 寄 了')).toBe('那寄了')
    expect(normalizeOcrText('你 好 吗 ？')).toBe('你好吗？')
    expect(normalizeOcrText('明 天 有 空 吗')).toBe('明天有空吗')
  })

  it('保留英文单词之间的空格', () => {
    expect(normalizeOcrText('hello world')).toBe('hello world')
    expect(normalizeOcrText('我 用 iPhone 15 Pro')).toBe('我用 iPhone 15 Pro')
  })

  it('处理空串与多余空格', () => {
    expect(normalizeOcrText('')).toBe('')
    expect(normalizeOcrText('   ')).toBe('')
    expect(normalizeOcrText('a   b')).toBe('a b')
  })
})

describe('parseChatFromLines', () => {
  const W = 1000

  it('按位置区分对方(左)和我(右)', () => {
    const lines: OcrLine[] = [
      { text: '在 吗', x: 100, y: 100, w: 80, h: 24 },
      { text: '在 的', x: 800, y: 140, w: 80, h: 24 },
      { text: '明 天 有 空 吗', x: 100, y: 180, w: 180, h: 24 }
    ]
    const msgs = parseChatFromLines(lines, W)
    expect(msgs).toEqual([
      { side: 'them', text: '在吗' },
      { side: 'me', text: '在的' },
      { side: 'them', text: '明天有空吗' }
    ])
  })

  it('长气泡(中心偏左)按右边缘对齐也能判成我 — 手机截图场景', () => {
    const W = 440
    const lines: OcrLine[] = [
      { text: '你 好', x: 88, y: 100, w: 98, h: 40 },
      { text: '你 好 呀', x: 298, y: 160, w: 90, h: 40 },
      { text: '我 是 一 名 程 序 员 然 后 现 在 在 天 津 东 丽', x: 76, y: 220, w: 304, h: 40 },
      { text: '这 个 是 我 的 个 人 网 站 上 边 有 我 的 联 系 方 式', x: 64, y: 300, w: 316, h: 40 }
    ]
    const msgs = parseChatFromLines(lines, W)
    expect(msgs.map((m) => m.side)).toEqual(['them', 'me', 'me', 'me'])
  })

  it('对方发的长气泡(中心超过 58%)也不会判反', () => {
    const W = 1000
    const lines: OcrLine[] = [
      { text: '第 一 条 对 方', x: 300, y: 100, w: 200, h: 24 },
      { text: '我 发 的 一', x: 750, y: 140, w: 180, h: 24 },
      { text: '我 发 的 二', x: 700, y: 180, w: 230, h: 24 },
      { text: '对 方 发 的 一 条 很 长 很 长 的 消 息', x: 300, y: 220, w: 640, h: 24 }
    ]
    const msgs = parseChatFromLines(lines, W)
    expect(msgs.map((m) => m.side)).toEqual(['them', 'me', 'me', 'them'])
  })

  it('同一侧紧挨的多行合并成一条消息', () => {
    const lines: OcrLine[] = [
      { text: '今 天 加 班 好 累', x: 100, y: 100, w: 200, h: 24 },
      { text: '不 想 说 话 了', x: 100, y: 127, w: 160, h: 24 }
    ]
    const msgs = parseChatFromLines(lines, W)
    expect(msgs).toHaveLength(1)
    expect(msgs[0]).toEqual({ side: 'them', text: '今天加班好累不想说话了' })
  })

  it('不同侧或间隔较大的行不合并', () => {
    const lines: OcrLine[] = [
      { text: '哈 哈', x: 100, y: 100, w: 60, h: 24 },
      { text: '你 笑 什 么', x: 100, y: 200, w: 100, h: 24 }
    ]
    const msgs = parseChatFromLines(lines, W)
    expect(msgs).toHaveLength(2)
  })

  it('忽略空行并按 y 排序', () => {
    const lines: OcrLine[] = [
      { text: '  ', x: 100, y: 50, w: 10, h: 24 },
      { text: '第 二 句', x: 100, y: 200, w: 100, h: 24 },
      { text: '第 一 句', x: 100, y: 100, w: 100, h: 24 }
    ]
    const msgs = parseChatFromLines(lines, W)
    expect(msgs.map((m) => m.text)).toEqual(['第一句', '第二句'])
  })

  it('宽度非法或空输入返回空数组', () => {
    expect(parseChatFromLines([], W)).toEqual([])
    expect(parseChatFromLines([{ text: 'a', x: 0, y: 0, w: 10, h: 10 }], 0)).toEqual([])
  })
})

describe('mergeMessageBatches(滚动截屏合并)', () => {
  const msg = (text: string, side: ChatMessage['side'] = 'them'): ChatMessage => ({ side, text })

  it('按重叠部分合并,不重复加', () => {
    const existing = [msg('想约你吃饭'), msg('哪家啊', 'me'), msg('就在你们公司楼下')]
    const batch = [msg('周末有空吗？'), msg('看情况，怎么了', 'me'), msg('想约你吃饭')]
    expect(mergeMessageBatches(existing, batch).map((m) => m.text)).toEqual([
      '周末有空吗？',
      '看情况，怎么了',
      '想约你吃饭',
      '哪家啊',
      '就在你们公司楼下'
    ])
  })

  it('忽略标点空格差异与包含关系', () => {
    const existing = [msg('想约你吃饭，新开了一家日料'), msg('哪家啊？', 'me')]
    const batch = [msg('在吗'), msg('想约你吃饭 新开了一家日料')]
    expect(mergeMessageBatches(existing, batch).map((m) => m.text)).toEqual([
      '在吗',
      '想约你吃饭，新开了一家日料',
      '哪家啊？'
    ])
  })

  it('允许 existing 头部有界面噪声(侧栏联系人等)', () => {
    const existing = [msg('小明'), msg('张三'), msg('周末有空吗？')]
    const batch = [msg('在吗'), msg('周末有空吗？')]
    const merged = mergeMessageBatches(existing, batch)
    expect(merged.map((m) => m.text)).toEqual(['在吗', '小明', '张三', '周末有空吗？'])
  })

  it('容忍 OCR 错字(相似度匹配)', () => {
    const existing = [msg('七点有点晚 六点半吧'), msg('行 六点半楼下见', 'me')]
    const batch = [msg('那周五晚上'), msg('七有点晚六点半吧')]
    expect(mergeMessageBatches(existing, batch).map((m) => m.text)).toEqual([
      '那周五晚上',
      '七点有点晚 六点半吧',
      '行 六点半楼下见'
    ])
  })

  it('有截图漏行 / 顺序颠倒时也能对齐(允许两边跳过)', () => {
    const existing = [
      msg('对了你上次说的那家店还开吗'),
      msg('行 六点半楼下见', 'me'),
      msg('周六下午可以去坐坐'),
      msg('开着呢 就在地铁口', 'me'),
      msg('好 周六我先去占位', 'me'),
      msg('昨天称重了两斤'),
      msg('没有啊 怎么了', 'me')
    ]
    // 更早的一屏:少了「行 六点半楼下见」,且「开着呢/周六下午」顺序反了
    const batch = [
      msg('在吗'),
      msg('在的 刚下班', 'me'),
      msg('对了你上次说的那家店还开吗'),
      msg('开着呢 就在地铁口', 'me'),
      msg('周六下午可以去坐坐'),
      msg('好 周六我先去占位', 'me'),
      msg('昨天称重重了两斤'),
      msg('没有啊 怎么了', 'me')
    ]
    expect(mergeMessageBatches(existing, batch).map((m) => m.text)).toEqual([
      '在吗',
      '在的 刚下班',
      '对了你上次说的那家店还开吗',
      '行 六点半楼下见',
      '周六下午可以去坐坐',
      '开着呢 就在地铁口',
      '好 周六我先去占位',
      '昨天称重了两斤',
      '没有啊 怎么了'
    ])
  })

  it('没有重叠时直接拼在前面', () => {
    const existing = [msg('新消息')]
    const batch = [msg('很老的消息')]
    expect(mergeMessageBatches(existing, batch).map((m) => m.text)).toEqual(['很老的消息', '新消息'])
  })

  it('空输入', () => {
    expect(mergeMessageBatches([msg('a')], [])).toHaveLength(1)
    expect(mergeMessageBatches([], [msg('a')])).toHaveLength(1)
  })

  it('dedupeConsecutive 去掉连续重复', () => {
    const list = [msg('小明'), msg('小明'), msg('在吗'), msg('在吗'), msg('在吗', 'me')]
    expect(dedupeConsecutive(list)).toEqual([msg('小明'), msg('在吗'), msg('在吗', 'me')])
  })
})

describe('parsePastedTranscript(手动粘贴)', () => {
  it('解析「对方: / 我:」结构化文本', () => {
    const r = parsePastedTranscript('对方: 周末有空吗\n我: 看情况\n对方: 想约你吃饭')
    expect(r.structured).toBe(true)
    expect(r.messages).toEqual([
      { side: 'them', text: '周末有空吗' },
      { side: 'me', text: '看情况' },
      { side: 'them', text: '想约你吃饭' }
    ])
  })

  it('没有前缀时视为原文(structured=false)', () => {
    const r = parsePastedTranscript('小明 12:30\n周末有空吗\n\n我 12:31\n有啊')
    expect(r.structured).toBe(false)
    expect(r.messages.length).toBeGreaterThan(0)
  })

  it('续行接到上一条', () => {
    const r = parsePastedTranscript('对方: 今天加班\n好累\n我: 辛苦了')
    expect(r.structured).toBe(true)
    expect(r.messages[0]).toEqual({ side: 'them', text: '今天加班\n好累' })
  })
})

describe('buildTranscript / tailMessages', () => {
  it('生成对话文本', () => {
    expect(
      buildTranscript([
        { side: 'them', text: '在吗' },
        { side: 'me', text: '在的' }
      ])
    ).toBe('对方: 在吗\n我: 在的')
  })

  it('只保留最近 N 条', () => {
    const msgs = [1, 2, 3, 4, 5].map((n) => ({ side: 'them' as const, text: String(n) }))
    expect(tailMessages(msgs, 3).map((m) => m.text)).toEqual(['3', '4', '5'])
    expect(tailMessages(msgs, 0)).toHaveLength(5)
  })
})
