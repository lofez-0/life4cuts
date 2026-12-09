import type { KioskApi } from './index'

declare global {
  interface Window {
    kiosk: KioskApi
  }
}
