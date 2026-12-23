import { app, BrowserWindow, Menu, powerSaveBlocker, session, shell } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { loadConfig, getConfig } from './config'
import { CrashBackoff } from './crashBackoff'
import { registerIpc, relaunchApp } from './ipc'
import { cancelInstallOnQuit, installUpdateNow, startAutoUpdate } from './autoUpdate'
import { log, pruneOldLogs } from './logger'
import { startUploader } from './uploader'
import { startDriveMaintenance } from './drive'
import { startPrinterMonitor } from './printer'

// 축제 현장에서 하루 종일 켜두는 키오스크라서 "죽지 않고, 죽어도 다시 살아나는 것"을 우선한다.

let mainWindow: BrowserWindow | null = null
let allowQuit = false

// 렌더러가 계속 죽으면 GPU 를 끄고 다시 켠다 (아래 render-process-gone 참고).
// Chromium 도 --disable-gpu 를 읽지만, 확실히 하려고 하드웨어 가속도 직접 끈다 (ready 전에 불러야 한다)
const GPU_OFF_FLAG = '--disable-gpu'
if (process.argv.includes(GPU_OFF_FLAG)) app.disableHardwareAcceleration()

process.on('uncaughtException', (err) => log.error('uncaughtException', err))
process.on('unhandledRejection', (err) => log.error('unhandledRejection', err))
// GPU, 카메라(비디오 캡처) 같은 내부 프로세스가 죽으면 화면이 하얗게 될 수 있어 원인을 남긴다
app.on('child-process-gone', (_, details) => log.error('내부 프로세스 종료', details))

// 앱이 두 번 켜지면 카메라를 서로 잡으려다 둘 다 안 되므로 하나만 실행한다
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })
  app.whenReady().then(bootstrap)
}

function quitApp(): void {
  allowQuit = true
  app.quit()
}

/**
 * 관리자가 "앱 다시 시작"을 누름. 내려받아 둔 업데이트가 있으면 설치한 뒤 다시 켜고,
 * 없으면 그냥 다시 켠다.
 */
function restartApp(): void {
  allowQuit = true
  if (installUpdateNow()) return // 설치 파일이 앱을 끄고 다시 켠다
  relaunchApp()
  app.quit()
}

async function bootstrap(): Promise<void> {
  electronApp.setAppUserModelId('com.lofez.life4cuts')
  await loadConfig()
  log.info(
    `앱 시작 v${app.getVersion()}${process.argv.includes(GPU_OFF_FLAG) ? ' (GPU 끔: 화면이 계속 죽어 다시 켠 상태)' : ''}`
  )
  void pruneOldLogs()

  // 카메라 권한 자동 허용 (그 외 권한은 거부)
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) =>
    callback(permission === 'media')
  )
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media')

  // 기본 메뉴(보기 → 개발자 도구 등)를 없앤다. 키보드가 연결돼 있어도 Alt 로 메뉴를 열 수 없게
  Menu.setApplicationMenu(null)

  // 화면 꺼짐/절전 방지
  powerSaveBlocker.start('prevent-display-sleep')

  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

  registerIpc(() => mainWindow, quitApp, restartApp)
  startAutoUpdate((state) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update:state', state)
  })
  await startUploader().catch((e) => log.error('업로드 큐 시작 실패', e))
  startDriveMaintenance()
  // 첫 손님 전에 프린터 상태를 읽어 둔다 (인쇄를 보낼 때 PowerShell 을 기다리지 않게)
  startPrinterMonitor()

  createWindow()
}

function createWindow(): void {
  const kiosk = getConfig().kiosk && !is.dev

  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    show: false,
    kiosk,
    fullscreen: kiosk,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      // 배포판에서는 개발자 도구를 열 수 없게 한다 (열리면 PIN 없이 앱을 조작할 수 있다)
      devTools: is.dev,
      // 키오스크 화면은 다른 창에 가려져도 느려지면 안 된다 (카운트다운, 촬영 영상 만들기)
      backgroundThrottling: false
    }
  })
  mainWindow = win

  win.on('ready-to-show', () => win.show())
  win.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {})

  // 키오스크에서 Alt+F4 등으로 닫히지 않게 한다 (관리자 화면의 "앱 종료"로만 끈다)
  win.on('close', (e) => {
    if (kiosk && !allowQuit) {
      e.preventDefault()
      log.warn('키오스크 모드에서 창 닫기를 막았습니다')
    }
  })
  win.on('closed', () => {
    mainWindow = null
  })

  // 앱 메뉴를 없애서 Electron 기본 F11(전체 화면) 단축키도 사라졌다.
  // 키오스크가 아닐 때(개발 모드, 관리자가 키오스크를 끈 경우)만 F11 로 전체 화면을 켜고 끈다.
  // 키오스크 모드에서는 손님이 전체 화면을 빠져나가지 못하게 그대로 막아 둔다.
  if (!kiosk) {
    win.webContents.on('before-input-event', (e, input) => {
      if (input.type !== 'keyDown' || input.key !== 'F11' || input.isAutoRepeat) return
      e.preventDefault()
      win.setFullScreen(!win.isFullScreen())
    })
  }

  // 외부 링크나 다른 페이지로 이동하지 않게 막는다
  win.webContents.setWindowOpenHandler((details) => {
    if (is.dev) shell.openExternal(details.url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl && url.startsWith(devUrl)) return
    e.preventDefault()
  })

  // 화면(렌더러)이 죽거나 멈추면 다시 띄운다.
  // 불러오자마자 계속 죽으면 1초마다 끝없이 반복하지 않도록 점점 오래 기다리고,
  // 5분 안에 6번 죽으면 GPU 를 끄고 앱을 한 번 다시 켠다 (이미 GPU 를 끈 상태면 30초 간격으로만 다시 불러온다)
  const crashes = new CrashBackoff()
  let reloadTimer: NodeJS.Timeout | null = null
  let relaunching = false
  win.webContents.on('render-process-gone', (_, details) => {
    if (relaunching) return
    let decision = crashes.record()
    const count = crashes.recentCount()
    if (decision.action === 'relaunch') {
      if (!process.argv.includes(GPU_OFF_FLAG)) {
        relaunching = true
        log.error(`렌더러가 5분 안에 ${count}번 죽어 GPU 를 끄고 앱을 다시 켭니다`, details)
        // 금방 다시 켜지는 동안 설치 파일이 끼어들면 앱이 꺼진 채로 남을 수 있어 이번에는 설치하지 않는다
        cancelInstallOnQuit()
        relaunchApp([GPU_OFF_FLAG])
        app.exit(0)
        return
      }
      log.error(`렌더러가 5분 안에 ${count}번 죽었습니다 (이미 GPU 를 끈 상태라 다시 켜지 않음)`)
      decision = { action: 'reload', delayMs: 30_000 }
    }
    const waitSec = decision.delayMs / 1000
    if (decision.delayMs > 1000) {
      log.error(`렌더러 종료 (5분 안에 ${count}번째), ${waitSec}초 뒤 다시 불러옵니다`, details)
    } else {
      log.error('렌더러 종료, 다시 불러옵니다', details)
    }
    if (reloadTimer) clearTimeout(reloadTimer)
    reloadTimer = setTimeout(() => {
      reloadTimer = null
      log.info('화면을 다시 불러옵니다')
      loadRenderer(win)
    }, decision.delayMs)
  })
  let unresponsiveTimer: NodeJS.Timeout | null = null
  win.on('unresponsive', () => {
    log.warn('화면이 응답하지 않습니다')
    unresponsiveTimer = setTimeout(() => {
      log.error('15초 동안 응답이 없어 화면을 다시 불러옵니다')
      win.webContents.forcefullyCrashRenderer()
    }, 15_000)
  })
  win.on('responsive', () => {
    if (unresponsiveTimer) clearTimeout(unresponsiveTimer)
    unresponsiveTimer = null
  })

  loadRenderer(win)
}

function loadRenderer(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.on('window-all-closed', () => app.quit())
