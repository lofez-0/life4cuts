import { contextBridge, ipcRenderer } from 'electron'
import type {
  AdminStatus,
  AppConfig,
  CheckResult,
  DriveStatus,
  FinalizeRequest,
  FinalizeResult,
  FramePayload,
  HealthItem,
  PrinterHealth,
  PrinterInfo,
  SessionStatus,
  StartSessionResult,
  UnlockResult,
  VideoKind
} from '../shared/types'
import type { UpdateState, UpdateStatus } from '../shared/update'

const api = {
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke('config:get'),
  saveConfig: (next: AppConfig): Promise<AppConfig> => ipcRenderer.invoke('config:save', next),

  listFrames: (): Promise<FramePayload[]> => ipcRenderer.invoke('frames:list'),

  startSession: (): Promise<StartSessionResult> => ipcRenderer.invoke('session:start'),
  saveOriginal: (id: string, index: number, data: ArrayBuffer): Promise<void> =>
    ipcRenderer.invoke('session:saveOriginal', id, index, data),
  reserveDownload: (id: string): Promise<{ url: string | null }> =>
    ipcRenderer.invoke('session:reserveDownload', id),
  finalizeSession: (req: FinalizeRequest): Promise<FinalizeResult> =>
    ipcRenderer.invoke('session:finalize', req),
  saveVideo: (id: string, kind: VideoKind, data: ArrayBuffer, ext: 'mp4' | 'webm'): Promise<void> =>
    ipcRenderer.invoke('session:saveVideo', id, kind, data, ext),
  sessionStatus: (id: string): Promise<SessionStatus> => ipcRenderer.invoke('session:status', id),

  listPrinters: (): Promise<PrinterInfo[]> => ipcRenderer.invoke('printers:list'),
  printersHealth: (): Promise<PrinterHealth[]> => ipcRenderer.invoke('printers:health'),
  testPrint: (jpeg: ArrayBuffer): Promise<CheckResult> => ipcRenderer.invoke('print:test', jpeg),
  testUpload: (): Promise<CheckResult> => ipcRenderer.invoke('upload:test'),
  driveStatus: (): Promise<DriveStatus> => ipcRenderer.invoke('drive:status'),
  health: (): Promise<HealthItem[]> => ipcRenderer.invoke('health:get'),
  connectDrive: (): Promise<CheckResult> => ipcRenderer.invoke('drive:connect'),
  disconnectDrive: (): Promise<void> => ipcRenderer.invoke('drive:disconnect'),

  // 자동 업데이트: 상태를 한 번 받아 온 뒤에는 메인에서 바뀔 때마다 onUpdateState 로 받는다
  updateStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke('update:get'),
  onUpdateState: (callback: (state: UpdateState) => void): (() => void) => {
    const listener: (_event: unknown, state: UpdateState) => void = (_, state) => callback(state)
    ipcRenderer.on('update:state', listener)
    return () => ipcRenderer.removeListener('update:state', listener)
  },

  // 관리자 잠금은 메인이 갖는다. 아래 관리용 기능은 unlockAdmin 에 성공한 뒤에만 동작한다
  unlockAdmin: (pin: string): Promise<UnlockResult> => ipcRenderer.invoke('admin:unlock', pin),
  lockAdmin: (): Promise<void> => ipcRenderer.invoke('admin:lock'),
  touchAdmin: (): Promise<void> => ipcRenderer.invoke('admin:touch'),
  getAdminConfig: (): Promise<AppConfig> => ipcRenderer.invoke('admin:getConfig'),
  adminStatus: (): Promise<AdminStatus> => ipcRenderer.invoke('admin:status'),
  openPath: (which: 'save' | 'logs' | 'frames'): Promise<string> =>
    ipcRenderer.invoke('admin:openPath', which),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('admin:pickFolder'),
  pickKeyFile: (): Promise<string | null> => ipcRenderer.invoke('admin:pickKeyFile'),

  quit: (): Promise<void> => ipcRenderer.invoke('app:quit'),
  relaunch: (): Promise<void> => ipcRenderer.invoke('app:relaunch'),
  checkUpdate: (): Promise<void> => ipcRenderer.invoke('update:check'),

  log: (level: 'info' | 'warn' | 'error', message: string): void =>
    ipcRenderer.send('log', level, message)
}

export type KioskApi = typeof api

contextBridge.exposeInMainWorld('kiosk', api)
