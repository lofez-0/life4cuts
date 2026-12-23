import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { is } from '@electron-toolkit/utils'
import { stat, statfs, writeFile, mkdir } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import type { AdminStatus, AppConfig, FinalizeRequest, VideoKind } from '../shared/types'
import { getConfig, saveConfig } from './config'
import { loadFrames, userFramesDir } from './frames'
import { log, logDir } from './logger'
import { listPrinters, printersHealth, testPrint } from './printer'
import { connectDrive, disconnectDrive, driveStatus, refillIdPool } from './drive'
import {
  countSessionsToday,
  finalizeSession,
  reserveDownload,
  saveVideo,
  saveOriginal,
  sessionStatus,
  startSession
} from './session'
import { nudgeUploader, testUpload, uploadQueueInfo } from './uploader'
import { getHealth } from './health'
import { checkForUpdate, updateStatus } from './autoUpdate'
import { assertOriginalIndex, clampCopies, isAppUrl } from './ipcValidate'
import { AdminLock, redactConfig } from './adminLock'

/**
 * 앱을 다시 켠다. electron-builder 의 portable 빌드는 임시 폴더에 풀려서 돌고
 * 끝나면 그 폴더가 지워지므로, process.execPath 대신 원래 portable exe 로 다시 켜야 한다.
 * extraArgs 는 이미 있으면 다시 붙이지 않는다.
 */
export function relaunchApp(extraArgs: string[] = []): void {
  const portableExe = process.env['PORTABLE_EXECUTABLE_FILE']
  const args = process.argv.slice(1)
  const missing = extraArgs.filter((a) => !args.includes(a))
  const opts: Electron.RelaunchOptions = {}
  if (portableExe) opts.execPath = portableExe
  if (missing.length) opts.args = [...args, ...missing]
  log.info(
    `앱을 다시 켭니다${portableExe ? ` (portable: ${portableExe})` : ''}${missing.length ? ` 추가 옵션: ${missing.join(' ')}` : ''}`
  )
  app.relaunch(opts)
}

/** IPC 를 보낸 화면이 이 앱의 페이지인지 (다른 페이지로 넘어갔거나 외부 프레임이면 거부) */
function fromAppPage(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  const devUrl = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined
  return isAppUrl(event.senderFrame?.url, devUrl, join(__dirname, '../renderer/index.html'))
}

/** ipcMain.handle 에 보낸 쪽 확인을 더한 것 */
function handle<A extends unknown[], R>(
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: A) => R
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromAppPage(event)) {
      log.warn(
        `앱 페이지가 아닌 곳에서 온 IPC 를 거부했습니다: ${channel} ${event.senderFrame?.url ?? '(frame 없음)'}`
      )
      throw new Error(`허용되지 않은 요청: ${channel}`)
    }
    return fn(event, ...(args as A))
  })
}

const adminLock = new AdminLock()

/**
 * 관리자 화면에서만 쓰는 IPC. 메인이 가진 잠금이 풀려 있을 때만 받는다
 * (손님 화면에서 개발자 도구 등으로 직접 불러도 앱 종료·폴더 열기·설정 바꾸기를 못 하게)
 */
function adminHandle<A extends unknown[], R>(
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: A) => R
): void {
  handle(channel, (event, ...args: A) => {
    if (!adminLock.isUnlocked()) {
      throw new Error('관리자 잠금 상태입니다. PIN을 다시 입력해 주세요.')
    }
    adminLock.touch()
    return fn(event, ...args)
  })
}

const OPEN_PATHS = ['save', 'logs', 'frames'] as const
type OpenPathKind = (typeof OPEN_PATHS)[number]
const LOG_LEVELS = ['info', 'warn', 'error'] as const

export function registerIpc(
  getWindow: () => BrowserWindow | null,
  onQuit: () => void,
  onRestart: () => void
): void {
  // 손님 화면용 설정에는 관리자 PIN 과 비밀값을 넣지 않는다 (관리자 화면은 admin:getConfig)
  handle('config:get', () => redactConfig(getConfig()))

  // ── 관리자 잠금 ──
  handle('admin:unlock', (_, pin: unknown) => {
    const r = adminLock.tryUnlock(pin, getConfig().adminPin)
    if (r.ok) log.info('관리자 화면 잠금을 풀었습니다')
    else if (r.retryAfterSec > 0)
      log.warn(`관리자 PIN 을 여러 번 틀려 ${r.retryAfterSec}초 동안 입력을 막습니다`)
    return r
  })
  handle('admin:lock', () => adminLock.lock())
  adminHandle('admin:touch', () => undefined)
  adminHandle('admin:getConfig', () => getConfig())
  adminHandle('config:save', async (_, next: AppConfig) => {
    // PIN 이 빈 채로 오면(손님용 설정을 그대로 저장하는 실수) 기본값 0000 으로 돌아가지 않게 지금 PIN 을 둔다
    const pin = typeof next?.adminPin === 'string' && next.adminPin ? next.adminPin : null
    const saved = await saveConfig({ ...next, adminPin: pin ?? getConfig().adminPin })
    nudgeUploader()
    // Drive 로 바꿨으면 QR 용 폴더 ID 를 바로 준비해 둔다 (연결 안 됐으면 아무것도 안 함)
    if (saved.upload.enabled && saved.upload.provider === 'drive') void refillIdPool()
    return redactConfig(saved)
  })

  handle('frames:list', () => loadFrames())

  handle('session:start', () => startSession())
  handle('session:saveOriginal', (_, id: string, index: number, data: ArrayBuffer) =>
    saveOriginal(id, assertOriginalIndex(index), data)
  )
  handle('session:reserveDownload', (_, id: string) => reserveDownload(id))
  handle('session:finalize', (_, req: FinalizeRequest) =>
    finalizeSession({ ...req, copies: clampCopies(req?.copies, getConfig().print.maxCopies) })
  )
  handle(
    'session:saveVideo',
    (_, id: string, kind: VideoKind, data: ArrayBuffer, ext: 'mp4' | 'webm') =>
      saveVideo(id, kind === 'live' ? 'live' : 'timelapse', data, ext === 'mp4' ? 'mp4' : 'webm')
  )
  handle('session:status', (_, id: string) => sessionStatus(id))

  handle('printers:list', () => listPrinters())
  handle('printers:health', () => printersHealth())
  adminHandle('print:test', async (_, jpeg: ArrayBuffer) => {
    const dir = join(tmpdir(), 'life4cuts')
    await mkdir(dir, { recursive: true })
    const path = join(dir, 'test-print.jpg')
    await writeFile(path, Buffer.from(jpeg))
    return testPrint(path)
  })
  adminHandle('upload:test', () => testUpload())
  adminHandle('drive:status', () => driveStatus())
  adminHandle('drive:connect', async () => {
    const r = await connectDrive()
    nudgeUploader()
    return r
  })
  adminHandle('drive:disconnect', () => disconnectDrive())

  adminHandle('admin:status', async (): Promise<AdminStatus> => {
    const config = getConfig()
    let freeDiskGb: number | null = null
    try {
      await mkdir(config.saveDir, { recursive: true })
      const s = await statfs(config.saveDir)
      freeDiskGb = Math.round(((s.bavail * s.bsize) / 1024 ** 3) * 10) / 10
    } catch {
      freeDiskGb = null
    }
    const q = uploadQueueInfo()
    return {
      saveDir: config.saveDir,
      freeDiskGb,
      uploadQueue: q.pending,
      lastUploadError: q.lastError,
      sessionsToday: await countSessionsToday(),
      logDir: logDir(),
      framesDir: userFramesDir()
    }
  })
  adminHandle('admin:openPath', async (_, which: OpenPathKind) => {
    if (!OPEN_PATHS.includes(which)) throw new Error(`잘못된 폴더 종류: ${String(which)}`)
    const path =
      which === 'save' ? getConfig().saveDir : which === 'logs' ? logDir() : userFramesDir()
    await mkdir(path, { recursive: true }).catch(() => {})
    // 설정의 저장 폴더는 사람이 적은 값이라 실제 폴더인지 확인한 뒤에만 연다 (파일을 실행하지 않게)
    if (which === 'save') {
      const isDir = await stat(path).then(
        (s) => s.isDirectory(),
        () => false
      )
      if (!isDir) {
        log.warn(`사진 폴더가 폴더가 아니라서 열지 않습니다: ${path}`)
        return `폴더가 아닙니다: ${path}`
      }
    }
    return shell.openPath(path)
  })
  adminHandle('admin:pickFolder', async () => {
    const win = getWindow()
    const r = win
      ? await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] })
      : await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })
  adminHandle('admin:pickKeyFile', async () => {
    const opts = {
      properties: ['openFile' as const],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    }
    const win = getWindow()
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : r.filePaths[0]
  })

  adminHandle('app:quit', () => onQuit())
  adminHandle('app:relaunch', () => onRestart())

  // ── 자동 업데이트 ──
  // 버전·상태는 누구나 읽을 수 있지만(관리자 화면이 열릴 때 첫 상태를 받아 간다), 확인은 관리자만 한다
  handle('update:get', () => updateStatus())
  adminHandle('update:check', () => checkForUpdate())

  // ── 상태 점검 (직원용 경고) ──
  handle('health:get', () => getHealth())

  ipcMain.on('log', (event, level: 'info' | 'warn' | 'error', message: string) => {
    if (!fromAppPage(event)) return
    if (!LOG_LEVELS.includes(level)) return
    log[level](`[renderer] ${String(message)}`)
  })
}
