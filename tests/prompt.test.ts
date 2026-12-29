import { describe, expect, it } from 'vitest'
import { buildPromptMessages, parseSuggestResult } from '../src/shared/prompt'
import { chatCompletionsUrl, isModelConfigured } from '../src/shared/modelEndpoint'
import type { ChatMessage } from '../src/shared/types'

const msgs: ChatMessage[] = [
  { side: 'them', text: '周末有空吗' },
  { side: 'me', text: '看情况 怎么了' },
  { side: 'them', text: '想约你吃饭' }
]

describe('buildPromptMessages', () => {
  it('包含对话文本、人设与 JSON 要求', () => {
    const out = buildPromptMessages(msgs, {
      app: '微信',
      title: '和小明的聊天',
      persona: { myIdentity: '程序员', otherIdentity: '设计妹子', relation: '相亲', style: '幽默', taboo: '不说教' },
      replyCount: 3
    })
    expect(out).toHaveLength(2)
    expect(out[0].role).toBe('system')
    expect(out[1].content).toContain('对方: 周末有空吗')
    expect(out[1].content).toContain('我: 看情况 怎么了')
    expect(out[1].content).toContain('微信')
    expect(out[1].content).toContain('程序员')
    expect(out[1].content).toContain('3 条')
    expect(out[1].content).toContain('JSON')
  })

  it('超长对话只取最近 N 条', () => {
    const many: ChatMessage[] = Array.from({ length: 50 }, (_, i) => ({
      side: i % 2 ? 'me' : 'them',
      text: `消息${i}`
    }))
    const out = buildPromptMessages(many, {
      persona: { myIdentity: '', otherIdentity: '', relation: '', style: '', taboo: '' },
      replyCount: 3,
      maxContextMessages: 5
    })
    expect(out[1].content).not.toContain('消息0')
    expect(out[1].content).toContain('消息49')
  })

  it('rawTranscript 原样作为聊天记录并换说明', () => {
    const out = buildPromptMessages([], {
      persona: { myIdentity: '', otherIdentity: '', relation: '', style: '', taboo: '' },
      replyCount: 3,
      rawTranscript: '小明 12:30\n周末有空吗\n我 12:31\n看情况'
    })
    expect(out[1].content).toContain('小明 12:30')
    expect(out[1].content).toContain('周末有空吗')
    expect(out[1].content).toContain('复制')
  })

  it('withImage 时加截图说明并要求返回 transcript', () => {
    const out = buildPromptMessages(msgs, {
      persona: { myIdentity: '', otherIdentity: '', relation: '', style: '', taboo: '' },
      replyCount: 3,
      withImage: true
    })
    expect(out[1].content).toContain('【截图说明】')
    expect(out[1].content).toContain('transcript')
    expect(out[1].content).toContain('靠右')
    expect(out[1].content).toContain('气泡')
  })

  it('人设全部留空时提示模型自行判断', () => {
    const out = buildPromptMessages(msgs, {
      persona: { myIdentity: '', otherIdentity: '', relation: '', style: '', taboo: '' },
      replyCount: 3
    })
    expect(out[1].content).toContain('没有预设人设')
    expect(out[1].content).toContain('自行判断')
  })
})

describe('parseSuggestResult', () => {
  it('解析标准 JSON', () => {
    const r = parseSuggestResult(
      '{"analysis":"对方在试探你的时间","replies":[{"style":"高情商","text":"周六正好有空"},{"style":"幽默","text":"看你想请我吃什么"}]}'
    )
    expect(r.analysis).toBe('对方在试探你的时间')
    expect(r.replies).toHaveLength(2)
    expect(r.replies[0]).toEqual({ style: '高情商', text: '周六正好有空' })
  })

  it('容忍 markdown 代码块和前后废话', () => {
    const r = parseSuggestResult('好的,这是建议:\n```json\n{"analysis":"a","replies":[{"style":"s","text":"t"}]}\n```\n希望有帮助')
    expect(r.replies).toEqual([{ style: 's', text: 't' }])
  })

  it('容忍字符串数组与尾逗号', () => {
    const r = parseSuggestResult('{"analysis":"","replies":["好的呀","周六见",],}')
    expect(r.replies.map((x) => x.text)).toEqual(['好的呀', '周六见'])
  })

  it('无法解析时按行兜底', () => {
    const r = parseSuggestResult('1. 好呀\n2. 没问题\n- 走吧')
    expect(r.replies.map((x) => x.text)).toEqual(['好呀', '没问题', '走吧'])
  })

  it('解析 transcript(截图直传时模型整理的对话)', () => {
    const r = parseSuggestResult(
      JSON.stringify({
        analysis: 'a',
        replies: [{ style: 's', text: 't' }],
        transcript: [
          { side: 'them', text: '你好' },
          { side: 'me', text: '你好呀' },
          { side: '我', text: '我是程序员' },
          { side: 'garbage', text: '   ' }
        ]
      })
    )
    expect(r.transcript).toEqual([
      { side: 'them', text: '你好' },
      { side: 'me', text: '你好呀' },
      { side: 'me', text: '我是程序员' }
    ])
  })

  it('解析 reply 的 quote 字段(化用的语录原文)', () => {
    const r = parseSuggestResult(
      '{"analysis":"","replies":[{"style":"幽默","text":"t","quote":"就像一朵花,我喜欢它,我没必要把它摘下。"},{"style":"简洁","text":"t2","quote":""}]}'
    )
    expect(r.replies[0].quote).toBe('就像一朵花,我喜欢它,我没必要把它摘下。')
    expect(r.replies[1].quote).toBeUndefined()
  })

  it('给了语录时提示优先参考并至少 1~2 条带语录味', () => {
    const out = buildPromptMessages(msgs, {
      persona: { myIdentity: '', otherIdentity: '', relation: '', style: '', taboo: '' },
      replyCount: 5,
      quotes: [{ kind: '情话', text: '就像一朵花,我喜欢它,我没必要把它摘下。', scene: '喜欢一个人但不必占有' }]
    })
    expect(out[1].content).toContain('【北疯小同学语录参考】')
    expect(out[1].content).toContain('1~2 条')
    expect(out[1].content).toContain('quote')
    expect(out[1].content).toContain('5 条')
  })

  it('限制最大条数', () => {
    const many = JSON.stringify({ analysis: '', replies: Array.from({ length: 10 }, (_, i) => ({ style: 's', text: `t${i}` })) })
    expect(parseSuggestResult(many, 3).replies).toHaveLength(3)
  })
})

describe('modelEndpoint', () => {
  it('归一化 chat/completions 地址', () => {
    expect(chatCompletionsUrl('https://api.deepseek.com/v1')).toBe('https://api.deepseek.com/v1/chat/completions')
    expect(chatCompletionsUrl('https://api.deepseek.com/v1/')).toBe('https://api.deepseek.com/v1/chat/completions')
    expect(chatCompletionsUrl('https://x.com/v1/chat/completions')).toBe('https://x.com/v1/chat/completions')
    expect(chatCompletionsUrl('')).toBe('')
  })

  it('判断模型是否配置', () => {
    expect(isModelConfigured({ baseURL: 'https://a', apiKey: '', model: 'm' })).toBe(true)
    expect(isModelConfigured({ baseURL: '', apiKey: 'k', model: 'm' })).toBe(false)
    expect(isModelConfigured({ baseURL: 'https://a', apiKey: 'k', model: '' })).toBe(false)
    expect(isModelConfigured(undefined)).toBe(false)
  })
})
