import { contextBridge, ipcRenderer } from 'electron'
import type {
  HubModel,
  ModelConfig,
  PanelState,
  SaveConfigResult,
  WingmanConfig,
  ZenModelOption,
  HistoryItem
} from '../shared/types'

const api = {
  getConfig: (): Promise<WingmanConfig> => ipcRenderer.invoke('wingman:get-config'),
  setConfig: (cfg: WingmanConfig): Promise<SaveConfigResult> => ipcRenderer.invoke('wingman:set-config', cfg),
  getState: (): Promise<PanelState> => ipcRenderer.invoke('wingman:get-state'),
  capture: (): Promise<boolean> => ipcRenderer.invoke('wingman:capture'),
  loadMore: (): Promise<boolean> => ipcRenderer.invoke('wingman:load-more'),
  suggestText: (text: string): Promise<boolean> => ipcRenderer.invoke('wingman:suggest-text', text),
  readClipboard: (): Promise<string> => ipcRenderer.invoke('wingman:read-clipboard'),
  hidePanel: (): Promise<void> => ipcRenderer.invoke('wingman:hide-panel'),
  openShot: (filePath: string): Promise<void> => ipcRenderer.invoke('wingman:open-shot', filePath),
  openShotDir: (): Promise<void> => ipcRenderer.invoke('wingman:open-shot-dir'),
  openSettings: (): Promise<void> => ipcRenderer.invoke('wingman:open-settings'),
  copy: (text: string): Promise<boolean> => ipcRenderer.invoke('wingman:copy', text),
  paste: (text: string): Promise<{ pasted: boolean }> => ipcRenderer.invoke('wingman:paste', text),
  testModel: (model: ModelConfig): Promise<{ ok: boolean; ms: number; reply?: string; error?: string }> =>
    ipcRenderer.invoke('wingman:test-model', model),
  hubModels: (baseURL: string, apiKey: string): Promise<{ ok: boolean; models?: HubModel[]; error?: string }> =>
    ipcRenderer.invoke('wingman:hub-models', { baseURL, apiKey }),
  getHistory: (): Promise<HistoryItem[]> => ipcRenderer.invoke('wingman:get-history'),
  clearHistory: (): Promise<boolean> => ipcRenderer.invoke('wingman:clear-history'),
  importZenModels: (): Promise<ZenModelOption[]> => ipcRenderer.invoke('wingman:import-zen-models'),
  quit: (): Promise<void> => ipcRenderer.invoke('wingman:quit'),
  onState: (cb: (state: PanelState) => void): (() => void) => {
    const listener = (_e: unknown, state: PanelState): void => cb(state)
    ipcRenderer.on('wingman:state', listener)
    return () => ipcRenderer.removeListener('wingman:state', listener)
  },
  onOpenPaste: (cb: () => void): (() => void) => {
    const listener = (): void => cb()
    ipcRenderer.on('wingman:open-paste', listener)
    return () => ipcRenderer.removeListener('wingman:open-paste', listener)
  }
}

export type WingmanApi = typeof api

contextBridge.exposeInMainWorld('wingman', api)
