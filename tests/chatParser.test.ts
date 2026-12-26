import { describe, expect, it } from 'vitest'
import { buildTranscript, normalizeOcrText, parseChatFromLines, tailMessages } from '../src/shared/chatParser'
import type { OcrLine } from '../src/shared/types'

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
