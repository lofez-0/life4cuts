import { onBeforeUnmount, ref, type Ref } from 'vue'
import { photoCrop } from '@shared/frame'
import { orderCameras, type CameraDevice } from '@shared/camera'
import { logError, logInfo } from './log'

// 웹캠 연결과 자동 복구.
// USB 가 잠깐 빠지거나 카메라가 멈추면 2초마다 다시 연결을 시도한다.
// 자동 모드에서는 내장/USB 카메라를 먼저 쓰고, 휴대폰·OBS 같은 가상 카메라는 뒤로 미룬다.
//
// 연결은 한 번에 하나만 진행한다: 다시 연결 타이머와 장치 변경 이벤트가 겹쳐도
// 가장 나중에 시작한 연결만 살리고 앞의 것은 받은 스트림을 끄고 그만둔다 (세대 번호).
// 촬영을 시작하면 lock() 으로 그 카메라만 다시 연결하게 해서, 촬영 도중 다른 카메라로 바뀌지 않게 한다.

export type CameraState = 'starting' | 'ready' | 'lost'

/** waitReady 결과: 이미 준비됨 / 기다렸다가 준비됨 / 시간 초과 */
export type WaitResult = 'ready' | 'waited' | 'timeout'

const OPEN_TIMEOUT_MS = 10_000
const RETRY_MS = 2_000

export interface CameraController {
  state: Ref<CameraState>
  message: Ref<string>
  start: () => Promise<void>
  /** 카메라가 준비될 때까지 기다린다. timeoutMs 가 지나면 'timeout' */
  waitReady: (timeoutMs?: number) => Promise<WaitResult>
  capture: (aspect: number, mirror: boolean) => Promise<Blob>
  /** 지금 카메라만 다시 연결하도록 묶는다 (촬영 중) */
  lock: () => void
  unlock: () => void
}

export function useCamera(
  video: Ref<HTMLVideoElement | null>,
  preferredLabel: () => string
): CameraController {
  const state = ref<CameraState>('starting')
  const message = ref('카메라를 켜는 중이에요')
  let stream: MediaStream | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  const readyWaiters: (() => void)[] = []
  /** 연결 시도마다 1씩 올린다. 끝났을 때 번호가 바뀌어 있으면 더 새 시도가 있다는 뜻 */
  let generation = 0
  /** 촬영 중에는 이 이름의 카메라만 쓴다 */
  let lockedLabel: string | null = null
  let currentLabel = ''

  function stopStream(): void {
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    if (video.value) video.value.srcObject = null
  }

  function clearRetry(): void {
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = null
  }

  function scheduleRetry(reason: string): void {
    if (disposed) return
    state.value = 'lost'
    message.value = reason
    clearRetry()
    retryTimer = setTimeout(() => void start(), RETRY_MS)
  }

  /** 실패할 때마다 다음 후보 카메라로 넘어간다 (자동 모드에서 가상 카메라가 응답하지 않을 때 대비) */
  let attempt = 0

  async function openStream(): Promise<MediaStream> {
    const devices = (await navigator.mediaDevices.enumerateDevices())
      .filter((d) => d.kind === 'videoinput')
      .map((d) => ({ deviceId: d.deviceId, label: d.label }))
    const order = lockedLabel
      ? devices.filter((d) => d.label === lockedLabel)
      : orderCameras(devices, preferredLabel())
    if (order.length === 0) {
      throw new Error(
        lockedLabel
          ? `촬영하던 카메라가 연결되어 있지 않습니다: ${lockedLabel}`
          : '연결된 카메라가 없습니다'
      )
    }
    const target = order[attempt % order.length]
    logInfo(`카메라 켜기 시도: ${target.label || '(이름 없음)'}`)

    const request = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        ...(target.deviceId ? { deviceId: { exact: target.deviceId } } : {}),
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      }
    })
    // 휴대폰 연결 카메라처럼 응답이 없는 카메라에 계속 묶여 있지 않도록 시간 제한을 둔다
    return new Promise((resolve, reject) => {
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        reject(
          new Error(`카메라가 ${OPEN_TIMEOUT_MS / 1000}초 안에 켜지지 않았습니다: ${target.label}`)
        )
      }, OPEN_TIMEOUT_MS)
      request.then(
        (s) => {
          clearTimeout(timer)
          // 시간 초과 뒤에 늦게 켜졌으면 바로 끈다
          if (timedOut) s.getTracks().forEach((t) => t.stop())
          else resolve(s)
        },
        (err) => {
          clearTimeout(timer)
          if (!timedOut) reject(err)
        }
      )
    })
  }

  async function start(): Promise<void> {
    if (disposed) return
    const gen = ++generation
    // 예약된 다시 연결이 있으면 이 시도로 대신한다 (두 번 열지 않게)
    clearRetry()
    stopStream()
    state.value = 'starting'
    /** 더 새 연결 시도가 시작됐거나 화면을 떠났으면 true */
    const stale = (): boolean => disposed || gen !== generation
    let s: MediaStream | null = null
    try {
      s = await openStream()
      if (stale()) {
        s.getTracks().forEach((t) => t.stop())
        return
      }
      stream = s
      const track = s.getVideoTracks()[0]
      track.addEventListener('ended', () => {
        // 이미 다른 연결로 바뀐 스트림이면 무시한다
        if (stream !== s) return
        logError('카메라 연결이 끊겼습니다')
        scheduleRetry('카메라 연결이 끊겼어요. 다시 연결하는 중이에요')
      })

      const v = video.value
      if (!v) throw new Error('video element 없음')
      v.srcObject = s
      await v.play()
      if (v.videoWidth === 0) {
        await new Promise<void>((r) =>
          v.addEventListener('loadedmetadata', () => r(), { once: true })
        )
      }
      if (stale()) return
      // 카메라 처리 프로세스가 죽은 직후에는 2x2 같은 빈 영상이 올 수 있다 → 연결된 것으로 보지 않는다
      if (track.readyState !== 'live' || v.videoWidth < 64 || v.videoHeight < 64) {
        throw new Error(`카메라 영상이 나오지 않습니다 (${v.videoWidth}x${v.videoHeight})`)
      }
      attempt = 0
      currentLabel = track.label
      state.value = 'ready'
      message.value = ''
      logInfo(`카메라 연결: ${track.label} ${v.videoWidth}x${v.videoHeight}`)
      readyWaiters.splice(0).forEach((fn) => fn())
    } catch (err) {
      // 더 새 시도에 밀려 깨진 경우(play() 의 AbortError 등)는 실패로 세지 않는다
      if (stale()) {
        if (s && stream !== s) s.getTracks().forEach((t) => t.stop())
        return
      }
      attempt++
      logError('카메라를 켜지 못했습니다', err)
      scheduleRetry(
        lockedLabel
          ? '카메라 연결이 끊겼어요. 카메라 케이블을 확인해 주세요'
          : '카메라를 찾고 있어요. 연결을 확인해 주세요'
      )
    }
  }

  function onDeviceChange(): void {
    // 연결 중이거나 이미 잘 되고 있으면 건드리지 않는다 (Windows 는 이벤트가 여러 번 온다)
    if (state.value === 'lost') void start()
  }
  navigator.mediaDevices.addEventListener('devicechange', onDeviceChange)

  function waitReady(timeoutMs = Infinity): Promise<WaitResult> {
    const v = video.value
    if (state.value === 'ready' && v && v.readyState >= 2) return Promise.resolve('ready')
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | null = null
      const done = (): void => {
        if (timer) clearTimeout(timer)
        resolve('waited')
      }
      readyWaiters.push(done)
      if (Number.isFinite(timeoutMs)) {
        timer = setTimeout(() => {
          const i = readyWaiters.indexOf(done)
          if (i >= 0) readyWaiters.splice(i, 1)
          resolve('timeout')
        }, timeoutMs)
      }
    })
  }

  /** 지금 화면을 aspect(가로/세로) 비율로 가운데를 잘라 JPEG 로 만든다 */
  async function capture(aspect: number, mirror: boolean): Promise<Blob> {
    const v = video.value
    if (!v || v.videoWidth === 0) throw new Error('카메라 영상이 없습니다')
    // 원본 해상도를 최대한 살린다
    const c = photoCrop(v.videoWidth, v.videoHeight, aspect)

    const canvas = document.createElement('canvas')
    canvas.width = c.outW
    canvas.height = c.outH
    const ctx = canvas.getContext('2d')!
    if (mirror) {
      ctx.translate(c.outW, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(v, c.sx, c.sy, c.sw, c.sh, 0, 0, c.outW, c.outH)
    return new Promise((resolve, reject) =>
      // 0.88: 휴대폰·인쇄에서 차이가 거의 없고 0.93 보다 파일이 30% 안팎 작아 업로드가 빠르다
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('캡처 실패'))), 'image/jpeg', 0.88)
    )
  }

  function lock(): void {
    lockedLabel = currentLabel || null
  }

  function unlock(): void {
    lockedLabel = null
  }

  onBeforeUnmount(() => {
    disposed = true
    generation++
    clearRetry()
    navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange)
    stopStream()
  })

  return { state, message, start, waitReady, capture, lock, unlock }
}

/**
 * 관리자 화면용: 연결된 카메라 이름 목록.
 * 카메라를 켜지 않고 이름만 읽는다 (휴대폰 연결 카메라 등을 켜다가 화면이 멈추는 문제 방지).
 */
export async function listCameras(): Promise<CameraDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((d) => d.kind === 'videoinput' && d.label)
    .map((d) => ({ deviceId: d.deviceId, label: d.label }))
}
