import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DEFAULT_CONFIG } from '../shared/defaults'
import type { HistoryItem, WingmanConfig } from '../shared/types'

function dataFile(name: string): string {
  return join(app.getPath('userData'), name)
}

function readJson<T>(file: string, fallback: T): T {
  try {
    if (!existsSync(file)) return fallback
    return JSON.parse(readFileSync(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

function writeJson(file: string, data: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')
}

export function mergeConfig(saved: Partial<WingmanConfig> | undefined): WingmanConfig {
  const s = saved || {}
  return {
    ...DEFAULT_CONFIG,
    ...s,
    model: { ...DEFAULT_CONFIG.model, ...(s.model || {}) },
    persona: { ...DEFAULT_CONFIG.persona, ...(s.persona || {}) },
    crop: { ...DEFAULT_CONFIG.crop, ...(s.crop || {}) }
  }
}

export function loadConfig(): WingmanConfig {
  return mergeConfig(readJson<Partial<WingmanConfig>>(dataFile('config.json'), {}))
}

export function saveConfig(cfg: WingmanConfig): WingmanConfig {
  const merged = mergeConfig(cfg)
  writeJson(dataFile('config.json'), merged)
  return merged
}

export function loadHistory(): HistoryItem[] {
  const list = readJson<HistoryItem[]>(dataFile('history.json'), [])
  return Array.isArray(list) ? list : []
}

export function addHistory(item: HistoryItem): void {
  const list = loadHistory()
  list.unshift(item)
  writeJson(dataFile('history.json'), list.slice(0, 50))
}

export function clearHistory(): void {
  writeJson(dataFile('history.json'), [])
}
