import { app } from 'electron'
import { autoUpdater, type Logger } from 'electron-updater'
import { downloadPercent, type UpdateState, type UpdateStatus } from '../shared/update'
import { log } from './logger'

/**
 * 새 버전을 찾아 조용히 내려받아 둔다. 설치는 앱이 꺼질 때 자동으로 되고,
 * 관리자가 앱을 다시 시작하면 설치한 뒤 다시 켠다 (index.ts 의 restartApp).
 * 인터넷이 안 되거나 내려받기에 실패해도 앱은 그대로 돈다.
 */

/** 앱을 켠 뒤 처음 확인하기까지 기다리는 시간 (시작할 때의 다른 준비와 겹치지 않게) */
export const FIRST_CHECK_DELAY_MS = 30_000
/** 그 뒤로 새 버전을 확인하는 간격 */
export const CHECK_INTERVAL_MS = 60 * 60 * 1000

let state: UpdateState = { phase: 'idle' }
/** 내려받고 있는 버전 */
let pendingVersion = ''
let notify: ((state: UpdateState) => void) | null = null
let enabled = false

function setState(next: UpdateState): void {
  state = next
  if (notify) notify(next)
}

/** 라이브러리의 영어 메시지도 앱 로그에 남긴다 (현장에서 왜 안 됐는지 볼 수 있게) */
const updaterLog: Logger = {
  info: (message) => log.info(`[업데이트] ${message}`),
  warn: (message) => log.warn(`[업데이트] ${message}`),
  error: (message) => log.error(`[업데이트] ${message}`),
  debug: () => undefined
}

export function updateStatus(): UpdateStatus {
  return { appVersion: app.getVersion(), state }
}

/**
 * 새 버전이 있는지 바로 확인한다 (정해진 간격마다, 또는 관리자가 "새 버전 확인"을 누를 때).
 * 이미 내려받는 중이거나 받아 둔 버전이 있으면 하지 않는다
 * (그때 인터넷이 끊겨 있으면 멀쩡한 설치 준비 상태가 "실패"로 바뀐다).
 */
export function checkForUpdate(): void {
  if (!enabled || state.phase === 'downloading' || state.phase === 'ready') return
  autoUpdater
    .checkForUpdates()
    .then((result) => result?.downloadPromise)
    // 실패는 아래 'error' 이벤트에서 기록하고 화면에 알린다. 여기서는 같은 오류가 두 번 남지 않게만 한다
    .catch(() => undefined)
}

/**
 * 내려받아 둔 업데이트가 있으면 조용히 설치하고 앱을 다시 켠다. 설치를 시작했으면 true.
 * 설치를 시작하지 못했으면 false 라서, 호출한 쪽이 앱만 다시 켜면 된다.
 * 호출한 쪽은 먼저 창 닫기를 허용해야 한다 (키오스크 모드는 창이 닫히지 않게 막고 있다).
 */
export function installUpdateNow(): boolean {
  if (state.phase !== 'ready') return false
  log.info(`새 버전 ${state.version}을 설치하고 앱을 다시 켭니다`)
  autoUpdater.quitAndInstall(true, true)
  // 설치 파일을 실행하지 못하면 그 자리에서 'error' 이벤트가 와서 상태가 failed 로 바뀐다
  if (updateStatus().state.phase === 'ready') return true
  cancelInstallOnQuit()
  return false
}

/** 이번 종료 때는 업데이트를 설치하지 않는다 (금방 다시 켜지는 경우 설치와 부딪히지 않게) */
export function cancelInstallOnQuit(): void {
  autoUpdater.autoInstallOnAppQuit = false
}

export function startAutoUpdate(onChange: (state: UpdateState) => void): void {
  notify = onChange
  // 개발 모드(빌드하지 않고 켠 경우)와 포터블 버전은 설치 파일이 없어서 자동 업데이트가 안 된다
  if (!app.isPackaged) return setState({ phase: 'disabled', reason: 'dev' })
  if (process.env['PORTABLE_EXECUTABLE_FILE'])
    return setState({ phase: 'disabled', reason: 'portable' })

  enabled = true
  autoUpdater.logger = updaterLog
  // 새 버전이 있으면 묻지 않고 내려받고, 앱이 꺼질 때 설치한다
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('checking-for-update', () => setState({ phase: 'checking' }))
  autoUpdater.on('update-available', (info) => {
    pendingVersion = info.version
    log.info(`새 버전 발견: ${info.version}`)
    setState({ phase: 'downloading', version: info.version, percent: 0 })
  })
  autoUpdater.on('update-not-available', () => setState({ phase: 'current' }))
  autoUpdater.on('download-progress', (progress) =>
    setState({
      phase: 'downloading',
      version: pendingVersion,
      percent: downloadPercent(progress.percent)
    })
  )
  autoUpdater.on('update-downloaded', (info) => {
    log.info(`새 버전 ${info.version} 내려받기 완료`)
    setState({ phase: 'ready', version: info.version })
  })
  autoUpdater.on('error', (err) => {
    // 인터넷이 잠깐 끊긴 것일 수 있으니 앱을 멈추지 않고 다음 주기에 다시 시도한다
    log.warn(`업데이트 확인 실패: ${err.message}`)
    setState({ phase: 'failed', message: err.message })
  })

  setTimeout(checkForUpdate, FIRST_CHECK_DELAY_MS)
  setInterval(checkForUpdate, CHECK_INTERVAL_MS)
}
