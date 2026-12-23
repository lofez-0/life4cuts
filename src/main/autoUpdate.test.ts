import { EventEmitter } from 'events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ updater: null as unknown as FakeUpdater, packaged: true }))

class FakeUpdater extends EventEmitter {
  autoDownload = false
  autoInstallOnAppQuit = false
  logger: unknown = null
  checkForUpdates = vi.fn(() => Promise.resolve(null))
  quitAndInstall = vi.fn()
}

vi.mock('electron', () => ({
  app: {
    getVersion: () => '1.1.0',
    get isPackaged() {
      return h.packaged
    }
  }
}))
vi.mock('electron-updater', () => ({
  get autoUpdater() {
    return h.updater
  }
}))
vi.mock('./logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

async function start(): Promise<typeof import('./autoUpdate')> {
  const m = await import('./autoUpdate')
  m.startAutoUpdate(() => undefined)
  return m
}

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.unstubAllEnvs()
  h.updater = new FakeUpdater()
  h.packaged = true
})

describe('startAutoUpdate', () => {
  it('켠 뒤 조금 있다가 확인하고, 그 뒤로는 일정한 간격으로 확인한다', async () => {
    const m = await start()
    expect(h.updater.checkForUpdates).not.toHaveBeenCalled()
    vi.advanceTimersByTime(m.FIRST_CHECK_DELAY_MS)
    expect(h.updater.checkForUpdates).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(m.CHECK_INTERVAL_MS)
    expect(h.updater.checkForUpdates).toHaveBeenCalledTimes(2)
  })

  it('개발 모드와 포터블에서는 확인하지 않는다', async () => {
    h.packaged = false
    const dev = await start()
    dev.checkForUpdate()
    expect(dev.updateStatus().state).toEqual({ phase: 'disabled', reason: 'dev' })

    vi.resetModules()
    h.packaged = true
    vi.stubEnv('PORTABLE_EXECUTABLE_FILE', 'E:\\life4cuts-portable.exe')
    const portable = await start()
    portable.checkForUpdate()
    expect(portable.updateStatus().state).toEqual({ phase: 'disabled', reason: 'portable' })
    expect(h.updater.checkForUpdates).not.toHaveBeenCalled()
  })

  it('내려받는 중이거나 받아 둔 버전이 있으면 다시 확인하지 않는다', async () => {
    const m = await start()
    h.updater.emit('update-available', { version: '1.2.0' })
    m.checkForUpdate()
    h.updater.emit('update-downloaded', { version: '1.2.0' })
    m.checkForUpdate()
    expect(h.updater.checkForUpdates).not.toHaveBeenCalled()
    expect(m.updateStatus().state).toEqual({ phase: 'ready', version: '1.2.0' })
  })

  it('실패한 뒤에는 다시 확인할 수 있다', async () => {
    const m = await start()
    h.updater.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'))
    expect(m.updateStatus().state.phase).toBe('failed')
    m.checkForUpdate()
    expect(h.updater.checkForUpdates).toHaveBeenCalledTimes(1)
  })
})

describe('installUpdateNow', () => {
  it('받아 둔 버전이 없으면 설치하지 않는다', async () => {
    const m = await start()
    expect(m.installUpdateNow()).toBe(false)
    expect(h.updater.quitAndInstall).not.toHaveBeenCalled()
  })

  it('받아 둔 버전이 있으면 조용히 설치하고 다시 켠다', async () => {
    const m = await start()
    h.updater.emit('update-downloaded', { version: '1.2.0' })
    expect(m.installUpdateNow()).toBe(true)
    expect(h.updater.quitAndInstall).toHaveBeenCalledWith(true, true)
  })

  it('설치를 시작하지 못하면 false 를 돌려주고, 꺼질 때 다시 설치하려 하지 않는다', async () => {
    const m = await start()
    h.updater.emit('update-downloaded', { version: '1.2.0' })
    h.updater.quitAndInstall.mockImplementation(() => {
      h.updater.emit('error', new Error('설치 파일 없음'))
    })
    expect(m.installUpdateNow()).toBe(false)
    expect(h.updater.autoInstallOnAppQuit).toBe(false)
  })
})
