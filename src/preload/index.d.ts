import type { WingmanApi } from './index'

declare global {
  interface Window {
    wingman: WingmanApi
  }
}

export {}
